// Extensions made by other people: what one is, what it may ask for, and how
// it speaks with the page. docs/extensions.md is the guide for whoever makes one.
//
// An extension is two or three files: cerberus.json, which says what it is,
// one file of code, and a style sheet if it wants one. Its code runs in a
// frame that is closed off from Cerberus (server/extensions/frame.ts) and can
// reach nothing but the few things listed here, each only when its
// cerberus.json asked for it and the player saw that before putting it in.

export const EXTENSION_FORMAT = 1;
export const MANIFEST = "cerberus.json";
/** The topic an author gives a repository on GitHub so that it can be found. */
export const TOPIC = "cerberus-extension";
export const EXTENSION_LIMITS = { code: 1_000_000, style: 200_000, manifest: 20_000, name: 60, about: 400, saved: 1_000_000, ask: 60_000, message: 20_000, perDay: 200 } as const;
/** What one may spend in a day before it has to wait, in dollars, until the player says otherwise. */
export const DAY_CAP = { usual: 0.5, most: 20 } as const;

/** What an extension may use. The words are shown before it is put in. */
export const USES = {
  story: "Read the story you have open: its words, the scene, and the pages of the people in it.",
  send: "Change what you write before it is sent, and add a private note for the narrator.",
  ai: "Ask your AI things of its own. Each costs what any request costs, up to a limit a day that you can change.",
} as const;
export type Use = keyof typeof USES;
export const isUse = (v: unknown): v is Use => typeof v === "string" && Object.hasOwn(USES, v);

export interface Manifest {
  name: string;
  version: string;
  about: string;
  author: string;
  uses: Use[];
  /** The file its code is in, and its style sheet or "". */
  code: string;
  style: string;
}

export interface Extension extends Manifest {
  id: string;
  /** "owner/name" on GitHub, or "" when it was brought in as files. */
  repo: string;
  /** The exact version of the repository that is here. */
  commit: string;
  on: boolean;
  /** Today's requests to an AI and what they cost; what it cost since it was put in; its limit for a day. */
  today: { asked: number; usd: number };
  totalUsd: number;
  dayCap: number;
  /** Changes whenever its files do, so that a page knows to open it again. */
  stamp: string;
}

/** One that is not here yet, shown before it is put in. */
export interface Offered {
  manifest: Manifest;
  repo: string;
  commit: string;
  /** Set when it is here already: the version in use, and what the new one asks for that the old did not. */
  here: { version: string; newUses: Use[] } | null;
}

/** One found on GitHub by its topic. Nobody has looked at it. */
export interface Found {
  repo: string;
  about: string;
  stars: number;
  updated: string;
}

/** Cerberus's own words for what was wrong with a cerberus.json, or the manifest. */
export function readManifest(text: string): Manifest | { why: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return { why: `Its ${MANIFEST} can't be read: it is not JSON.` };
  }
  const o = (typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const word = (key: string, most: number): string => (typeof o[key] === "string" ? (o[key] as string).replace(/\s+/g, " ").trim().slice(0, most) : "");
  if (o.format !== EXTENSION_FORMAT) return { why: typeof o.format === "number" && o.format > EXTENSION_FORMAT ? "It was made for a newer Cerberus. Update Cerberus first." : `Its ${MANIFEST} has to say "format": ${EXTENSION_FORMAT}.` };
  const name = word("name", EXTENSION_LIMITS.name);
  if (!name) return { why: `Its ${MANIFEST} gives it no name.` };
  const file = (key: string, ending: string): string | null => {
    const at = word(key, 200);
    return at === "" || (new RegExp(`^[\\w-][\\w./-]*\\.${ending}$`).test(at) && !at.includes("..") && !at.includes("//")) ? at : null;
  };
  const code = file("code", "js");
  const style = file("style", "css");
  if (!code) return { why: `Its ${MANIFEST} has to name one .js file under "code".` };
  if (style === null) return { why: `The "style" in its ${MANIFEST} has to be a .css file.` };
  const asked = Array.isArray(o.uses) ? o.uses : [];
  const unknown = asked.find((u) => !isUse(u));
  if (unknown !== undefined) return { why: `It asks to use "${String(unknown).slice(0, 40)}", which this Cerberus does not have.` };
  return { name, version: word("version", 30) || "0", about: word("about", EXTENSION_LIMITS.about), author: word("author", 80), uses: [...new Set(asked.filter(isUse))], code, style };
}

/** "owner/name" out of a link to a repository, or out of that itself. */
export function repoIn(link: string): string | null {
  const found = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?(?:[/?#].*)?$/.exec(link.trim());
  return found && !/^\.+$/.test(found[2]!) ? `${found[1]}/${found[2]}` : null;
}

// ---- what passes between the page and a frame ----------------------------------

/** What Cerberus announces. "send" waits a moment for an answer; the others want none. */
export const HOOK_NEEDS = { open: "story", reply: "story", person: "story", send: "send" } as const satisfies Record<string, Use>;
export type Hook = keyof typeof HOOK_NEEDS;
/** What an extension may ask for, and what it has to have asked to use first. */
export const CALL_NEEDS = { story: "story", ask: "ai", save: null, load: null } as const satisfies Record<string, Use | null>;
export type Call = keyof typeof CALL_NEEDS;

export interface SeenStory {
  title: string;
  world: string;
  /** The player's character. */
  you: string;
  scene: { place: string; time: string; weather: string };
  /** Everyone in the scene, you left out. */
  people: SeenPerson[];
  /** The newest hundred lines, oldest first. */
  lines: { id: number; by: "you" | "narrator"; text: string }[];
}
export interface SeenPerson {
  name: string;
  summary: string;
  look: string;
  voice: string;
  want: string;
  refuses: string;
  notes: string;
}
