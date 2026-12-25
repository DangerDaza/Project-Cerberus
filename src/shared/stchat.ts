// A SillyTavern chat file, read into lines a story can be made of.
//
// A chat is a .jsonl file: one JSON record to a line. The first record says
// whose chat it is (`user_name`, `character_name`, `chat_metadata`). Every
// other record is one line of the chat: `name` (who wrote it), `is_user`,
// `is_system` (hidden from the AI and left out of SillyTavern's own text
// export), `mes` (the words), and for a reply that was asked for more than
// once `swipes` (every version) with `swipe_id` (the one showing). `extra`
// holds what hangs on a line: a narrator's line and SillyTavern's own have a
// `type`, and pictures, the AI's thinking and translations sit there too.
//
// Everything here is pure and reads a text once from front to back: a chat
// is a file from outside, and nothing in it may hold the app up.

import { whatItIs, whatTextIs } from "./stkind.ts";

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
  /** Written as the story's narrator and not as anyone in it, whatever name it stands under. */
  teller: boolean;
}

export interface ChatRead {
  /** Who the chat says the player was. */
  playerName: string;
  /** Who the chat says it was with. A group chat names its members on their lines instead. */
  characterName: string;
  lines: ChatLine[];
  /** Lines of the story that are hidden from SillyTavern's AI. Left out, unless they were asked for. */
  hidden: number;
  /** Whether the hidden lines are among `lines` all the same. */
  withHidden: boolean;
  /** SillyTavern's own lines: comments, help texts, tool calls. Always left out. */
  own: number;
  /** Records with no words. Left out. */
  empty: number;
  /** Lines of the file that are not a record at all. Left out. */
  broken: number;
  /** What else the file holds and does not come along, each a plain sentence. */
  left: string[];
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

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
/** The words of a line or of one of its versions. One site's chats, which SillyTavern takes in as they are, wrap them in a record. */
const wordsOf = (v: unknown): string => (typeof v === "string" ? v : isRec(v) && typeof v.message === "string" ? v.message : "");

/** The kinds of line SillyTavern writes by itself. A narrator's line has a kind as well, and is a line of the story. */
const OWN_KINDS = new Set(["help", "welcome", "empty", "generic", "comment", "slash_commands", "formatting", "hotkeys", "macros", "welcome_prompt", "assistant_note"]);

/** Whether a hidden line is one of SillyTavern's own, and not a line of the story that was hidden. */
function isOwnLine(rec: Rec, extra: Rec): boolean {
  return OWN_KINDS.has(text(extra.type)) || Array.isArray(extra.tool_invocations) || rec.name === "SillyTavern System";
}

/** How many pictures and files hang on a line. Older chats have one picture under "image", and its other versions beside it. */
function attached(extra: Rec): number {
  const media = Array.isArray(extra.media) ? extra.media.length : Array.isArray(extra.image_swipes) && extra.image_swipes.length > 0 ? extra.image_swipes.length : text(extra.image) ? 1 : 0;
  const files = Array.isArray(extra.files) ? extra.files.length : isRec(extra.file) ? 1 : 0;
  return media + files + (text(extra.video) ? 1 : 0);
}

/** What a chat holds besides the words of its story, counted line by line. */
interface Seen {
  cut: number;
  versions: number;
  thinking: number;
  attached: number;
  translated: number;
  summed: number;
  splits: number;
  playerNames: Map<string, string>;
}

const things = (n: number, one: string, many: string): string => (n === 1 ? `1 ${one}` : `${n.toLocaleString("en-GB")} ${many}`);
const short = (words: string, most: number): string => (words.length <= most ? words : `${words.slice(0, most).trimEnd()}…`);

function leftOf(header: Rec | null, seen: Seen): string[] {
  const out: string[] = [];
  const meta = header && isRec(header.chat_metadata) ? header.chat_metadata : {};
  const quoted = (key: string): string => short(text(meta[key]).replace(/\s+/g, " "), 300);
  if (text(meta.main_chat)) out.push(`This file is a checkpoint or a branch of another chat, "${short(text(meta.main_chat), 120)}". It holds what the two share, and what came after they parted.`);
  if (seen.splits > 0) out.push(`Checkpoints or branches were made at ${things(seen.splits, "line", "lines")}. Each is a chat file of its own, and can be brought in as a story of its own.`);
  if (seen.playerNames.size > 1) out.push(`Your lines stand under more than one name: ${[...seen.playerNames.values()].slice(0, 6).join(", ")}. All of them become lines of the one you play.`);
  if (seen.cut > 0) out.push(`${things(seen.cut, "line is", "lines are")} longer than ${CHAT_LIMITS.text.toLocaleString("en-GB")} characters, and cut off there.`);
  if (seen.versions > 0) out.push(`${things(seen.versions, "reply has", "replies have")} more than ${CHAT_LIMITS.versions} versions. ${CHAT_LIMITS.versions} of them come along, the one that was showing among them.`);
  if (seen.attached > 0) out.push(`${things(seen.attached, "picture or other file hangs", "pictures or other files hang")} on its lines. Only the words come along.`);
  if (seen.thinking > 0) out.push(`The AI's own thinking, kept with ${things(seen.thinking, "reply", "replies")}, stays behind.`);
  if (seen.translated > 0) out.push(`${things(seen.translated, "line shows", "lines show")} a translation on SillyTavern's page. What comes along is what its AI wrote or was sent.`);
  if (seen.summed > 0) out.push("SillyTavern's own summary of the chat stays behind. Cerberus makes its notes from the lines themselves, when you have them read.");
  if (text(meta.note_prompt)) out.push(`The chat's author's note stays behind. It says: "${quoted("note_prompt")}"`);
  if (text(meta.scenario)) out.push(`The chat's own scenario stays behind. It says: "${quoted("scenario")}"`);
  if (text(meta.system_prompt) || text(meta.mes_example)) out.push("The chat has instructions or example talk of its own for the AI. They stay behind.");
  if (text(meta.world_info)) out.push(`The chat is tied to a lorebook called "${short(text(meta.world_info), 120)}". That is a file of its own, brought in on the Lorebooks page.`);
  return out;
}

/** The chat inside a file's text, or why it is none. With `hidden`, the lines hidden from SillyTavern's AI come along as well. */
export function readChatFile(file: string, options: { hidden?: boolean } = {}): ChatFile {
  const body = file.replace(/^\uFEFF/, "");
  const rows = body.split("\n");
  if (rows.length > CHAT_LIMITS.lines + 1) {
    return { ok: false, why: `That chat has more than ${CHAT_LIMITS.lines.toLocaleString("en-GB")} lines, which is more than Cerberus brings in as one story.` };
  }
  let header: Rec | null = null;
  let first = true;
  const chat: ChatRead = { playerName: "", characterName: "", lines: [], hidden: 0, withHidden: options.hidden === true, own: 0, empty: 0, broken: 0, left: [] };
  const seen: Seen = { cut: 0, versions: 0, thinking: 0, attached: 0, translated: 0, summed: 0, splits: 0, playerNames: new Map() };
  for (const row of rows) {
    const line = row.trim();
    if (!line) continue;
    let rec: unknown;
    try {
      rec = JSON.parse(line);
    } catch {
      if (first) return { ok: false, why: whyNoChat(body) };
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
      const other = whatItIs(rec, "chat");
      if (other && !("mes" in rec)) return { ok: false, why: other };
      // The record that says whose chat it is has no words of its own.
      if (!("mes" in rec) && ("chat_metadata" in rec || "user_name" in rec || "character_name" in rec)) {
        header = rec;
        continue;
      }
      if (!("mes" in rec)) return { ok: false, why: NOT_A_CHAT };
    }
    const extra = isRec(rec.extra) ? rec.extra : {};
    if (rec.is_system === true) {
      if (isOwnLine(rec, extra)) {
        chat.own += 1;
        continue;
      }
      chat.hidden += 1;
      if (!chat.withHidden) continue;
    }
    const whole = wordsOf(rec.mes);
    const mes = whole.slice(0, CHAT_LIMITS.text);
    const mine = rec.is_user === true;
    let versions = [mes];
    let showing = 0;
    if (!mine && Array.isArray(rec.swipes) && rec.swipes.length > 1) {
      // One that holds no words keeps its place, so that the number of the one showing still points at the right one.
      const all = rec.swipes.map((s) => wordsOf(s).slice(0, CHAT_LIMITS.text));
      const at = typeof rec.swipe_id === "number" && Number.isInteger(rec.swipe_id) && rec.swipe_id >= 0 && rec.swipe_id < all.length ? rec.swipe_id : all.length - 1;
      // What was on the page is the line's own words, whatever its list of versions says.
      if (mes.trim()) all[at] = mes;
      // Too many versions: the newest are kept, and the one that was showing always.
      const from = Math.max(0, Math.min(at, all.length - CHAT_LIMITS.versions));
      versions = all.slice(from, from + CHAT_LIMITS.versions);
      showing = at - from;
      if (all.length > CHAT_LIMITS.versions) seen.versions += 1;
    }
    seen.attached += attached(extra);
    if (!versions.some((v) => v.trim())) {
      chat.empty += 1;
      continue;
    }
    if (whole.length > CHAT_LIMITS.text) seen.cut += 1;
    if (text(extra.reasoning)) seen.thinking += 1;
    if (text(extra.display_text) && text(extra.display_text) !== whole.trim()) seen.translated += 1;
    if (text(extra.memory)) seen.summed += 1;
    if (text(extra.bookmark_link) || (Array.isArray(extra.branches) && extra.branches.length > 0)) seen.splits += 1;
    const name = plainName(typeof rec.name === "string" ? rec.name : "");
    if (mine && name) seen.playerNames.set(name.toLowerCase(), name);
    chat.lines.push({ mine, name, versions, showing, teller: !mine && (extra.type === "narrator" || isTeller(name)) });
  }
  if (chat.lines.length === 0) {
    // Everything in it is hidden. That is the chat all the same, so it is shown as if it had been asked for, and says so.
    if (chat.hidden > 0 && !chat.withHidden) return readChatFile(file, { hidden: true });
    return { ok: false, why: first ? (whatTextIs(body, "chat") ?? NOT_A_CHAT) : "That chat has no lines in it yet, so there is nothing to bring in." };
  }
  const said = (key: string): string => {
    const v = header?.[key];
    const name = typeof v === "string" ? plainName(v) : "";
    // SillyTavern writes "unused" where a newer chat no longer keeps the name.
    return name.toLowerCase() === "unused" ? "" : name;
  };
  chat.playerName = said("user_name") || chat.lines.find((l) => l.mine && l.name)?.name || "";
  chat.characterName = said("character_name") || (chat.lines.find((l) => !l.mine && !l.teller && l.name) ?? chat.lines.find((l) => !l.mine && l.name))?.name || "";
  chat.left = leftOf(header, seen);
  return { ok: true, chat };
}

/** Why a text whose first line is no record is not a chat. It can be one JSON document over many lines, and then it can be named. */
function whyNoChat(body: string): string {
  try {
    return whatItIs(JSON.parse(body), "chat") ?? NOT_A_CHAT;
  } catch {
    return whatTextIs(body, "chat") ?? NOT_A_CHAT;
  }
}

// ---- a line's words, as a story holds them ---------------------------------------------

/** Names a chat gives to whoever tells the story, who is nobody in it. */
const TELLERS = new Set(["narrator", "the narrator", "system", "game master", "gamemaster", "gm", "dm", "dungeon master", "storyteller", "sillytavern system", "assistant"]);

/** Whether a name is that of a teller of the story and not of someone in it. */
export function isTeller(name: string): boolean {
  return TELLERS.has(name.trim().toLowerCase());
}

/** The names a chat's story is told under, in small letters: each one all of whose lines are the narrator's. */
export function tellersIn(chat: ChatRead): Set<string> {
  const theirs = chat.lines.filter((l) => !l.mine && l.name);
  const people = new Set(theirs.filter((l) => !l.teller).map((l) => l.name.toLowerCase()));
  return new Set(theirs.map((l) => l.name.toLowerCase()).filter((n) => !people.has(n)));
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
  return text.replace(/\{\{\s*user\s*\}\}|<USER>/gi, () => playerName).replace(/\{\{\s*char\s*\}\}|<BOT>|<CHAR>/gi, () => name);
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
  /**
   * Set in a chat with several writers who each speak for themselves: a reply
   * that never says whose it is gets its writer's name put before it. Never
   * for replies that tell a story, where the name would make the telling
   * something that one of the people in it says.
   */
  sayWhose?: boolean;
}

/** Whether a text names someone: their whole name, or any longer word of it by itself. */
function mentions(text: string, name: string): boolean {
  const words = name.split(/\s+/).filter((w) => w.length > 2 && !/^(the|and|of|von|van|der|dr\.?|mr\.?|mrs\.?|ms\.?|sir|lady|lord)$/i.test(w));
  const any = [name, ...words].map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${any})(?![\\p{L}\\p{N}])`, "iu").test(text);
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
  if (by.sayWhose && by.name && by.name.length <= 60 && !isTeller(by.name)) {
    const all = out.join("\n\n");
    const at = out.findIndex((p) => !p.startsWith("["));
    if (at >= 0 && !mentions(all, by.name)) out[at] = `[${by.name}] ${out[at]!}`;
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
  /** Lines of the story that are hidden from SillyTavern's AI, and whether they were counted in with the rest. */
  hidden: number;
  withHidden: boolean;
  /** SillyTavern's own lines. Never brought in. */
  own: number;
  empty: number;
  broken: number;
  /** What else stays behind, each a plain sentence. */
  left: string[];
  /** Whether the chat stops on a line of the player's that was never answered. */
  endsOnPlayer: boolean;
  /** Whether lines in quotation marks look like the reply's own writer speaking: somebody writes who is no teller. */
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
  /** Bring in the lines hidden from SillyTavern's AI as well. */
  withHidden?: boolean;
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
