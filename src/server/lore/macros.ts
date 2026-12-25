// The few marks a lorebook entry's text can carry, and what becomes of them
// before the narrator reads it.
//
// Books written for SillyTavern use {{user}} for the player's character and
// {{char}} for the character the book belongs to, and a handful of other
// marks. The ones that make sense in Cerberus are filled in. Any other is
// left exactly as written, and the import says so, because guessing at what
// a mark was meant to do would change what the book says.
//
// No dice are thrown in here by themselves: the caller hands over the dice,
// so a test can load them.

export interface MacroNames {
  /** The player's character. */
  user: string;
  /** Who the entry's book belongs to. May be empty. */
  char: string;
}

/** The marks that are filled in. Everything else between double braces is left alone. */
const KNOWN = new Set(["user", "char", "noop", "newline", "trim", "random", "pick", "roll"]);

// Whatever stands between two braces and the next two, read in one pass. The
// spaces at its ends are taken off in code: a pattern that also allowed for
// them took the cube of a run of spaces to give up on it, and an entry may
// be 200,000 letters long.
const MACRO = /\{\{([^{}]*)\}\}/g;

/** What stands inside a mark, without the spaces at its ends. */
const insideOf = (m: RegExpMatchArray): string => (m[1] ?? "").trim();

function nameOf(inside: string): string {
  if (inside.startsWith("//")) return "//";
  return (/^[a-zA-Z_]+/.exec(inside)?.[0] ?? "").toLowerCase();
}

const TRIM_MARK = "\u0000trim\u0000";

/**
 * Take each {{trim}} out, with the empty lines on both sides of it. Done by
 * hand and not by a pattern, which would go over a long run of empty lines
 * once for every line in it.
 */
function withoutTrims(text: string): string {
  const pieces = text.split(TRIM_MARK);
  return pieces
    .map((piece, i) => {
      let from = 0;
      let to = piece.length;
      if (i > 0) while (from < to && piece[from] === "\n") from++;
      if (i < pieces.length - 1) while (to > from && piece[to - 1] === "\n") to--;
      return piece.slice(from, to);
    })
    .join("");
}

/** Marks in a text that Cerberus does not fill in, each once, as written. */
export function unknownMacros(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(MACRO)) {
    const inside = insideOf(m);
    const name = nameOf(inside);
    if (name === "//" || KNOWN.has(name)) continue;
    const written = `{{${inside.split(/[:\s]/)[0]}}}`;
    if (!out.includes(written)) out.push(written);
  }
  return out;
}

/** Whether a text can read differently from one reply to the next, by dice of its own. */
export function varies(text: string): boolean {
  for (const m of text.matchAll(MACRO)) {
    const name = nameOf(insideOf(m));
    if (name === "random" || name === "roll") return true;
  }
  return false;
}

/** Whether a text says {{char}} in any of the ways books do. */
export function saysChar(text: string): boolean {
  return /\{\{\s*char\s*\}\}|<BOT>|<CHAR>/i.test(text);
}

function choices(rest: string): string[] {
  // {{random::a::b}} keeps commas inside a choice; {{random:a,b}} is the older way.
  if (rest.startsWith("::")) return rest.slice(2).split("::");
  if (rest.startsWith(":")) return rest.slice(1).split(",");
  return [];
}

/** A number from a text, steady for the same text: for {{pick}}, which chooses once and keeps its choice. */
function steady(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100_000) / 100_000;
}

function roll(spec: string, random: () => number): string | null {
  const m = /^(\d{0,3})d(\d{1,5})\s*([+-]\s*\d{1,6})?$/i.exec(spec.trim()) ?? /^(\d{1,5})$/.exec(spec.trim());
  if (!m) return null;
  // {{roll:20}} is one die of that many sides.
  const count = m.length === 2 ? 1 : Math.max(1, Number(m[1] || "1"));
  const sides = Number(m.length === 2 ? m[1] : m[2]);
  const bonus = m.length === 2 || !m[3] ? 0 : Number(m[3].replace(/\s+/g, ""));
  if (!(sides > 0) || count > 100) return null;
  let total = bonus;
  for (let i = 0; i < count; i++) total += 1 + Math.floor(random() * sides);
  return String(total);
}

/**
 * A text with its marks filled in. `seed` tells one entry in one story from
 * another, so {{pick}} keeps the same choice there for good.
 */
export function fillMacros(text: string, names: MacroNames, random: () => number, seed = ""): string {
  if (!text.includes("{{") && !text.includes("<")) return text;
  let trims = false;
  let picks = 0;
  let out = text.replace(MACRO, (whole, raw: string) => {
    const inner = raw.trim();
    const name = nameOf(inner);
    if (name === "//") return "";
    if (name === "user" && /^user$/i.test(inner)) return names.user || whole;
    if (name === "char" && /^char$/i.test(inner)) return names.char || whole;
    if (name === "noop" && /^noop$/i.test(inner)) return "";
    if (name === "newline" && /^newline$/i.test(inner)) return "\n";
    if (name === "trim" && /^trim$/i.test(inner)) {
      trims = true;
      return TRIM_MARK;
    }
    if (name === "random" || name === "pick") {
      const list = choices(inner.slice(name.length));
      if (list.length === 0) return whole;
      const at = name === "pick" ? steady(`${seed}\n${picks++}\n${inner}`) : random();
      return (list[Math.min(list.length - 1, Math.floor(at * list.length))] ?? "").trim();
    }
    if (name === "roll") {
      const rest = inner.slice(4).replace(/^[:\s]+/, "");
      return roll(rest, random) ?? whole;
    }
    return whole;
  });
  if (trims) out = withoutTrims(out);
  if (names.user) out = out.replace(/<USER>/gi, names.user);
  if (names.char) out = out.replace(/<BOT>|<CHAR>/gi, names.char);
  return out;
}

/**
 * The lines at the very top of an entry that begin with two at-signs. Two of
 * them mean something: "@@activate" has the entry told whatever its keywords
 * say, "@@dont_activate" has it never told. They are taken off the text.
 * Any other such line is left where it is, as part of what the entry says,
 * and a line that begins with three at-signs is how a book writes a real
 * line that begins with two.
 */
export function readDecorators(content: string): { text: string; force: "on" | "off" | null } {
  if (!content.startsWith("@@")) return { text: content, force: null };
  const lines = content.split("\n");
  let force: "on" | "off" | null = null;
  let at = 0;
  for (; at < lines.length; at++) {
    const line = lines[at]!.trimEnd();
    if (line === "@@activate") force = "on";
    else if (line === "@@dont_activate") force = "off";
    else break;
  }
  const rest = lines.slice(at);
  if (rest[0]?.startsWith("@@@")) rest[0] = rest[0].slice(1);
  return { text: rest.join("\n"), force };
}

/** Lines at the top of an entry that begin with two at-signs and mean nothing to Cerberus. */
export function unknownDecorators(content: string): string[] {
  const out: string[] = [];
  if (!content.startsWith("@@")) return out;
  for (const raw of content.split("\n")) {
    const line = raw.trimEnd();
    if (!line.startsWith("@@") || line.startsWith("@@@")) break;
    if (line !== "@@activate" && line !== "@@dont_activate") out.push(line.split(/\s/)[0]!);
  }
  return [...new Set(out)];
}
