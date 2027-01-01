// A theme: everything about the look that can be swapped for something else.
//
// The stylesheet draws every screen from a short list of names (--ground,
// --now, --evil, --type, --column and the rest). A theme is one value for
// each of those names, kept as plain numbers and colours, never as a piece of
// stylesheet. That is what lets a theme be saved in a file, sent to another
// PC, and put into a page by the server without trusting what is in it.
//
// Three things hold in every theme, the ones that ship and the ones people
// make: the words can be read, what Evil caused and what Chaos caused can be
// read, and the two can be told from each other and from the words. `checkTheme`
// measures all three.

import { apartInColour, cleanHex, contrast, luminance, mix, seen, standingOff } from "./colour.ts";

// ---- typefaces ------------------------------------------------------------------

export interface Face {
  id: string;
  name: string;
  /** What kind of letters, in a word, for the list in Settings. */
  kind: string;
  /** The stylesheet's list of families: the face itself, then what to fall back on. */
  stack: string;
  /** A face for headings only: too ornate to read a page of. */
  headsOnly?: boolean;
}

/** The typefaces that travel with the app. Nothing is fetched while it runs. */
export const FACES: readonly Face[] = [
  { id: "instrument", name: "Instrument Sans", kind: "plain", stack: `"Instrument Sans Variable", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` },
  { id: "atkinson", name: "Atkinson Hyperlegible", kind: "plain, made to be read with ease", stack: `"Atkinson Hyperlegible Next Variable", system-ui, -apple-system, "Segoe UI", sans-serif` },
  { id: "archivo", name: "Archivo", kind: "plain, wide and heavy", stack: `"Archivo Variable", "Arial Black", system-ui, sans-serif` },
  { id: "sofia", name: "Sofia Sans Condensed", kind: "plain, narrow", stack: `"Sofia Sans Condensed Variable", "Arial Narrow", system-ui, sans-serif` },
  { id: "newsreader", name: "Newsreader", kind: "book", stack: `"Newsreader Variable", "Iowan Old Style", Georgia, serif` },
  { id: "literata", name: "Literata", kind: "book", stack: `"Literata Variable", "Iowan Old Style", Georgia, serif` },
  { id: "garamond", name: "EB Garamond", kind: "old book", stack: `"EB Garamond Variable", Garamond, Georgia, serif` },
  { id: "bitter", name: "Bitter", kind: "slab", stack: `"Bitter Variable", Rockwell, Georgia, serif` },
  { id: "jetbrains", name: "JetBrains Mono", kind: "one width, terminal", stack: `"JetBrains Mono Variable", ui-monospace, "Cascadia Mono", Consolas, monospace` },
  { id: "courier", name: "Courier Prime", kind: "one width, typewriter", stack: `"Courier Prime", "Courier New", Courier, monospace` },
  { id: "grenze", name: "Grenze Gotisch", kind: "black letter", stack: `"Grenze Gotisch Variable", "Old English Text MT", Georgia, serif`, headsOnly: true },
  { id: "league", name: "League Gothic", kind: "tall and narrow, like a poster", stack: `"League Gothic", "Arial Narrow", Impact, sans-serif`, headsOnly: true },
];

/** A typeface that is installed on the device itself is written "device:Its Name". */
const DEVICE = "device:";
const DEVICE_NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,47}$/u;

export function deviceFace(name: string): string {
  return `${DEVICE}${name.trim()}`;
}

/** The name of a device's own typeface, or null when the face is one that travels with the app. */
export function deviceFaceName(face: string): string | null {
  return face.startsWith(DEVICE) ? face.slice(DEVICE.length) : null;
}

/** A string as the stylesheet wants it: quoted, with anything but plain letters written as a number. */
function cssString(text: string): string {
  let out = "";
  for (const ch of text) out += /[A-Za-z0-9 ]/.test(ch) ? ch : `\\${ch.codePointAt(0)!.toString(16)} `;
  return `"${out}"`;
}

function stackOf(face: string): string {
  const own = deviceFaceName(face);
  if (own !== null) return `${cssString(own)}, system-ui, sans-serif`;
  return (FACES.find((f) => f.id === face) ?? FACES[0]!).stack;
}

export function faceName(face: string): string {
  return deviceFaceName(face) ?? (FACES.find((f) => f.id === face) ?? FACES[0]!).name;
}

// ---- what a theme is --------------------------------------------------------------

export const CARETS = ["block", "bar", "under"] as const;
export type Caret = (typeof CARETS)[number];

export const FACE_SHAPES = ["tall", "square", "round"] as const;
export type FaceShape = (typeof FACE_SHAPES)[number];

export const HEAD_CASES = ["none", "upper", "lower"] as const;
export type HeadCase = (typeof HEAD_CASES)[number];

export const PICTURES = ["colour", "grey"] as const;
export type Pictures = (typeof PICTURES)[number];

/**
 * How the pages are dressed. "plain" is words and hairs of line. "block" is
 * the front page carried on: a page's name in red blocks over a thick red
 * line, square corners, and buttons in the front page's tall capitals.
 */
export const DRESSES = ["plain", "block"] as const;
export type Dress = (typeof DRESSES)[number];

/** The mark that hangs in the margin beside the line you write on. The last one is no mark at all. */
export const MARKS = ["›", ">", "—", "·", "*", "+", "/", "~", "†", "¶", "§", ""] as const;
export type Mark = (typeof MARKS)[number];

export interface Theme {
  /** A word of small letters for one that ships; "own-" and some letters for one somebody made. */
  id: string;
  name: string;
  /** One line about it. */
  about: string;

  // colours, each "#rrggbb"
  /** The page itself. */
  ground: string;
  /** The words, from the newest and strongest down to the faintest that may still be read: now, k1, k2, k3, k4, floor. */
  text: [string, string, string, string, string, string];
  /** The hair of a line between two rows. */
  hair: string;
  /** A stronger line: under a box you fill in, round a key. Also a word that cannot be pressed. */
  edge: string;
  /** What Evil caused, and the wipe between pages. */
  evil: string;
  /** What Chaos caused. */
  chaos: string;

  // letters
  /** A face from FACES by its id, or "device:Name" for one installed on the device. */
  face: string;
  /** The face of headings, and of the list of pages. Empty for the same as the words. */
  headFace: string;
  /** Sizes, in pixels. */
  size: number;
  storySize: number;
  small: number;
  headSize: number;
  /** The list of pages down the left. */
  indexSize: number;
  /** The name over what someone says. */
  nameSize: number;
  /** Height of a line, as a multiple of the size of its letters. */
  lead: number;
  storyLead: number;
  /** How heavy the letters are: ordinary words, strong ones, headings, and your own line in the story. */
  weight: number;
  strong: number;
  headWeight: number;
  youWeight: number;
  /** Space between letters, in thousandths of the size of a letter. */
  track: number;
  headTrack: number;
  /** How wide headings are drawn, in percent. Only a face that has widths (Archivo) answers. */
  headStretch: number;
  headCase: HeadCase;

  // room
  /** How wide the column of words is, in pixels. */
  column: number;
  /** Between one part of a page and the next. */
  gap: number;
  /** Above and below one row of the story. */
  row: number;
  /** Between two paragraphs of one row. */
  para: number;
  /** How thick every drawn line is. */
  rule: number;
  /** How thick the line under a word that can be pressed is. */
  underline: number;

  // marks
  caret: Caret;
  mark: Mark;
  /** How wide a face beside the story is, in pixels, and what shape. */
  faceSize: number;
  faceShape: FaceShape;
  pictures: Pictures;
  dress: Dress;
}

/** Every number in a theme, with the least and most it may be. Anything outside is pulled back in. */
export const LIMITS = {
  size: [14, 24],
  storySize: [14, 26],
  small: [12, 18],
  headSize: [14, 44],
  indexSize: [14, 32],
  nameSize: [12, 24],
  lead: [1.2, 2],
  storyLead: [1.2, 2],
  weight: [300, 600],
  strong: [500, 900],
  headWeight: [300, 900],
  youWeight: [300, 700],
  track: [-30, 100],
  headTrack: [-50, 200],
  headStretch: [62, 125],
  column: [420, 860],
  gap: [14, 44],
  row: [8, 32],
  para: [0, 24],
  rule: [1, 3],
  underline: [1, 3],
  faceSize: [32, 72],
} as const satisfies Partial<Record<keyof Theme, readonly [number, number]>>;

type NumberKey = keyof typeof LIMITS;
const NUMBER_KEYS = Object.keys(LIMITS) as NumberKey[];
/** Numbers that may have a part after the point. All the others are whole. */
const FINE: ReadonlySet<NumberKey> = new Set(["lead", "storyLead", "size", "storySize", "small", "nameSize"]);

/** Plain letters on true black: the look Cerberus started with until Block letters. It is what every missing part of a theme falls back on. */
export const BLACK: Theme = {
  id: "black",
  name: "Black",
  about: "True black and plain letters. Nothing but the words.",
  ground: "#000000",
  text: ["#e2e2e2", "#c2c2c2", "#a6a6a6", "#8e8e8e", "#7c7c7c", "#767676"],
  hair: "#262626",
  edge: "#5c5c5c",
  evil: "#ff4a36",
  chaos: "#5fc8ff",
  face: "instrument",
  headFace: "",
  size: 17,
  storySize: 18,
  small: 14,
  headSize: 21,
  indexSize: 21,
  nameSize: 15,
  lead: 1.55,
  storyLead: 1.6,
  weight: 400,
  strong: 600,
  headWeight: 600,
  youWeight: 500,
  track: 0,
  headTrack: 0,
  headStretch: 100,
  headCase: "none",
  column: 620,
  gap: 26,
  row: 17,
  para: 10,
  rule: 1,
  underline: 1,
  caret: "block",
  mark: "›",
  faceSize: 46,
  faceShape: "tall",
  pictures: "colour",
  dress: "plain",
};

// ---- working the greys out ----------------------------------------------------------

/** How far each step of the words stands off the ground in the look Cerberus starts with. */
const STEPS = [16.21, 11.79, 8.63, 6.41, 5.03, 4.62] as const;
const HAIR_OFF = 1.39;
const EDGE_OFF = 3.14;

/**
 * The steps between a ground and the strongest colour of its words, and the
 * two lines, spaced as the look Cerberus starts with spaces them. However
 * faint the ink, no step is fainter than can be read with ease, as long as
 * the ink itself can be.
 */
export function greysFor(ground: string, ink: string): Pick<Theme, "text" | "hair" | "edge"> {
  const most = contrast(ink, ground);
  const least = STEPS[5];
  const spread = Math.max(0, most - least) / (STEPS[0] - least);
  const text = STEPS.map((step) => standingOff(ground, ink, least + (step - least) * spread)) as Theme["text"];
  text[0] = cleanHex(ink) ?? ink;
  return { text, hair: standingOff(ground, ink, HAIR_OFF), edge: standingOff(ground, ink, EDGE_OFF) };
}

/**
 * What a head caused, once it is no longer the newest thing said: half its
 * colour, half an ordinary grey. (Never name anything this file hands out
 * "then": a file that does is taken for a promise by whatever loads it.)
 */
export function paled(theme: Theme, head: "evil" | "chaos"): string {
  return mix(theme[head], theme.text[3], 0.5);
}

/** True when the ground is dark and the words are light. */
export function isDark(theme: Theme): boolean {
  return luminance(theme.ground) < luminance(theme.text[0]);
}

// ---- can it be read ------------------------------------------------------------------

export interface ThemeProblem {
  /** "stop": the theme cannot be saved like this. "warn": it can, and here is what is hard to read. */
  level: "stop" | "warn";
  text: string;
}

/** The least two colours may stand apart for words to be read with ease (the web's reading rules, level AA). */
export const READABLE = 4.5;
/** Under this, words cannot be made out at all. */
const LEGIBLE = 3;

const ratio = (n: number): string => `${(Math.floor(n * 10) / 10).toFixed(1)} to 1`;

const STEP_NAMES = ["The newest words", "The second grey", "The third grey", "The fourth grey", "The fifth grey", "The faintest grey"] as const;

/**
 * Everything about a theme that would make it hard to read, most serious
 * first. An empty list means every word, every head's colour and every line
 * can be made out.
 */
export function checkTheme(theme: Theme): ThemeProblem[] {
  const stops: ThemeProblem[] = [];
  const warns: ThemeProblem[] = [];
  const g = theme.ground;

  theme.text.forEach((colour, i) => {
    const c = contrast(colour, g);
    if (c >= READABLE) return;
    const text = `${STEP_NAMES[i]} stand${i === 0 ? "" : "s"} off the ground by ${ratio(c)}. It takes ${READABLE} to 1 to read with ease.`;
    if (i === 0 || c < LEGIBLE) stops.push({ level: "stop", text });
    else warns.push({ level: "warn", text });
  });

  let colours = 0;
  for (const head of ["evil", "chaos"] as const) {
    const who = head === "evil" ? "Evil's colour" : "Chaos's colour";
    const colour = theme[head];
    const c = contrast(colour, g);
    if (c < READABLE) stops.push({ level: "stop", text: `${who} stands off the ground by ${ratio(c)}. It takes ${READABLE} to 1 to read with ease.` });
    const faded = paled(theme, head);
    const cf = contrast(faded, g);
    if (cf < LEGIBLE) stops.push({ level: "stop", text: `${who}, once it has paled, stands off the ground by ${ratio(cf)}. That cannot be read.` });
    else if (cf < READABLE) warns.push({ level: "warn", text: `${who}, once it has paled, stands off the ground by ${ratio(cf)}. It takes ${READABLE} to 1 to read with ease.` });
    // A head's colour has to be a colour: next to the words, it must not pass for one more grey.
    if (seen(colour).strength < 0.07 || apartInColour(colour, theme.text[0]) < 0.07) {
      stops.push({ level: "stop", text: `${who} is too close to the colour of the words. Nobody could tell what ${head === "evil" ? "Evil" : "Chaos"} did.` });
    } else {
      colours++;
      if (apartInColour(faded, theme.text[3]) < 0.04) warns.push({ level: "warn", text: `${who}, once it has paled, is close to the grey of older words.` });
    }
  }
  // Said only of two colours: one that passes for a grey has been named already.
  if (colours === 2 && apartInColour(theme.evil, theme.chaos) < 0.15) {
    stops.push({ level: "stop", text: "Evil's colour and Chaos's colour are too alike to tell which head acted." });
  }

  if (contrast(theme.edge, g) < 1.8) {
    warns.push({ level: "warn", text: `The line under a box you fill in stands off the ground by ${ratio(contrast(theme.edge, g))}. It will be hard to see where to write.` });
  }
  return [...stops, ...warns];
}

export const hasStop = (problems: readonly ThemeProblem[]): boolean => problems.some((p) => p.level === "stop");

// ---- from a theme to the stylesheet's names ----------------------------------------

const px = (n: number): string => `${n}px`;

/**
 * The value of every name the stylesheet draws from, for one theme. These are
 * the only words a theme ever puts into a page, and each is built here from a
 * checked colour, a number or a face from the list: nothing a theme's file
 * says is passed through as written.
 */
export function themeVars(theme: Theme): Record<string, string> {
  const ratio = theme.faceShape === "tall" ? 1.26 : 1;
  const faceW = theme.faceSize;
  const faceH = Math.round(faceW * ratio);
  const smallW = Math.round(faceW * 0.826);
  const caretH = Math.round(theme.storySize * 1.22);
  const caretW = Math.round(theme.storySize * (theme.caret === "under" ? 0.6 : 0.5));
  const clip = theme.caret === "bar" ? "inset(0 calc(100% - 2px) 0 0)" : theme.caret === "under" ? "inset(calc(100% - 3px) 0 0 0)" : "none";
  const body = stackOf(theme.face);
  return {
    "--ground": theme.ground,
    "--now": theme.text[0],
    "--k1": theme.text[1],
    "--k2": theme.text[2],
    "--k3": theme.text[3],
    "--k4": theme.text[4],
    "--floor": theme.text[5],
    "--hair": theme.hair,
    "--edge": theme.edge,
    "--evil": theme.evil,
    "--chaos": theme.chaos,
    "--evil-then": paled(theme, "evil"),
    "--chaos-then": paled(theme, "chaos"),
    "--wipe": theme.evil,
    "--type": body,
    "--type-head": theme.headFace ? stackOf(theme.headFace) : body,
    "--size": px(theme.size),
    "--size-story": px(theme.storySize),
    "--small": px(theme.small),
    "--size-head": px(theme.headSize),
    "--size-index": px(theme.indexSize),
    "--size-name": px(theme.nameSize),
    "--lead": String(theme.lead),
    "--lead-story": String(theme.storyLead),
    "--weight": String(theme.weight),
    "--strong": String(theme.strong),
    "--weight-head": String(theme.headWeight),
    "--weight-you": String(theme.youWeight),
    "--track": theme.track === 0 ? "0" : `${theme.track / 1000}em`,
    "--track-head": theme.headTrack === 0 ? "0" : `${theme.headTrack / 1000}em`,
    "--stretch-head": `${theme.headStretch}%`,
    "--case-head": theme.headCase === "upper" ? "uppercase" : theme.headCase === "lower" ? "lowercase" : "none",
    "--column": px(theme.column),
    "--gap": px(theme.gap),
    "--row": px(theme.row),
    "--para": px(theme.para),
    "--rule": px(theme.rule),
    "--underline": px(theme.underline),
    "--face-w": px(faceW),
    "--face-h": px(faceH),
    "--face-w-s": px(smallW),
    "--face-h-s": px(Math.round(smallW * ratio)),
    "--face-ratio": String(ratio),
    "--face-round": theme.faceShape === "round" ? "50%" : "0",
    "--face-filter": theme.pictures === "colour" ? "none" : "grayscale(1)",
    "--gutter": px(faceW + 20),
    "--caret-w": px(caretW),
    "--caret-h": px(caretH),
    "--caret-clip": clip,
    "--mark": cssString(theme.mark),
    "color-scheme": isDark(theme) ? "dark" : "light",
  };
}

/** The same, as one rule a page can carry. It outranks the stylesheet's own starting values. */
export function themeCss(theme: Theme): string {
  const lines = Object.entries(themeVars(theme)).map(([name, value]) => `${name}:${value}`);
  return `:root[data-theme]{${lines.join(";")}}`;
}

// ---- reading one that came from somewhere --------------------------------------------

const ID_OWN = /^own-[a-z0-9]{6,16}$/;

export const isOwnId = (id: unknown): id is string => typeof id === "string" && ID_OWN.test(id);

/** A fresh name for a theme somebody made. */
export function newOwnId(): string {
  let out = "";
  for (let i = 0; i < 10; i++) out += "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)];
  return `own-${out}`;
}

const NAME_MAX = 40;
const ABOUT_MAX = 140;

function line(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  // Whatever marks the text carries, it is one line of ordinary letters.
  return value
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

function oneOf<T extends string>(value: unknown, all: readonly T[], fallback: T): T {
  return all.includes(value as T) ? (value as T) : fallback;
}

function face(value: unknown, fallback: string, forHeads: boolean): string {
  if (typeof value !== "string") return fallback;
  const own = deviceFaceName(value);
  if (own !== null) return DEVICE_NAME.test(own.trim()) ? deviceFace(own) : fallback;
  if (forHeads && value === "") return "";
  const known = FACES.find((f) => f.id === value);
  if (!known || (known.headsOnly && !forHeads)) return fallback;
  return known.id;
}

function number(value: unknown, key: NumberKey, fallback: number): number {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  const [least, most] = LIMITS[key];
  const kept = Math.min(most, Math.max(least, n));
  return FINE.has(key) ? Math.round(kept * 100) / 100 : Math.round(kept);
}

export type ReadTheme = { ok: true; theme: Theme } | { ok: false; error: string };

/**
 * A theme out of anything at all: a file somebody was sent, a form, a row
 * that was saved by an older Cerberus. What is missing is taken from the look
 * Cerberus starts with, a number outside its limits is pulled back in, and
 * anything that is not a colour where a colour belongs is refused, in words.
 * The result is safe to draw from whatever went in.
 */
export function readTheme(raw: unknown, base: Theme = BLACK): ReadTheme {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { ok: false, error: "That is not a theme." };
  const r = raw as Record<string, unknown>;

  const colour = (key: string, value: unknown, fallback: string): string | Error => {
    if (value === undefined) return fallback;
    return cleanHex(value) ?? new Error(`"${line(String(value), 30)}" is not a colour Cerberus can use for ${key}. Write it like #1a2b3c.`);
  };

  const ground = colour("the ground", r.ground, base.ground);
  if (ground instanceof Error) return { ok: false, error: ground.message };
  const evil = colour("Evil", r.evil, base.evil);
  if (evil instanceof Error) return { ok: false, error: evil.message };
  const chaos = colour("Chaos", r.chaos, base.chaos);
  if (chaos instanceof Error) return { ok: false, error: chaos.message };

  // The words: either all six steps, or just the strongest one, and the rest is worked out.
  let text: Theme["text"];
  let hair: string | Error;
  let edge: string | Error;
  if (Array.isArray(r.text)) {
    if (r.text.length !== 6) return { ok: false, error: "A theme has six greys for its words, from the newest down to the faintest." };
    const steps: string[] = [];
    for (const step of r.text as unknown[]) {
      const c = colour("the words", step, "");
      if (c instanceof Error) return { ok: false, error: c.message };
      steps.push(c);
    }
    text = steps as Theme["text"];
    const worked = greysFor(ground, text[0]);
    hair = colour("the lines", r.hair, worked.hair);
    edge = colour("the lines", r.edge, worked.edge);
  } else if (r.text !== undefined || r.ink !== undefined) {
    const ink = colour("the words", r.ink ?? r.text, base.text[0]);
    if (ink instanceof Error) return { ok: false, error: ink.message };
    const worked = greysFor(ground, ink);
    text = worked.text;
    hair = colour("the lines", r.hair, worked.hair);
    edge = colour("the lines", r.edge, worked.edge);
  } else {
    text = [...base.text];
    hair = colour("the lines", r.hair, base.hair);
    edge = colour("the lines", r.edge, base.edge);
  }
  if (hair instanceof Error) return { ok: false, error: hair.message };
  if (edge instanceof Error) return { ok: false, error: edge.message };

  const numbers = {} as Record<NumberKey, number>;
  for (const key of NUMBER_KEYS) numbers[key] = number(r[key], key, base[key]);

  const theme: Theme = {
    id: typeof r.id === "string" && /^[a-z0-9-]{1,40}$/.test(r.id) ? r.id : "",
    name: line(r.name, NAME_MAX) || "A theme with no name",
    about: line(r.about, ABOUT_MAX),
    ground,
    text,
    hair,
    edge,
    evil,
    chaos,
    face: face(r.face, base.face, false),
    headFace: face(r.headFace, base.headFace, true),
    ...numbers,
    headCase: oneOf(r.headCase, HEAD_CASES, base.headCase),
    caret: oneOf(r.caret, CARETS, base.caret),
    mark: oneOf(r.mark, MARKS, base.mark),
    faceShape: oneOf(r.faceShape, FACE_SHAPES, base.faceShape),
    pictures: oneOf(r.pictures, PICTURES, base.pictures),
    dress: oneOf(r.dress, DRESSES, base.dress),
  };
  return { ok: true, theme };
}

// ---- a theme as a file ------------------------------------------------------------------

/** What a theme's file holds: a word that says what it is, and the theme without its place in anyone's list. */
export interface ThemeFile {
  cerberus: "theme";
  version: 1;
  theme: Omit<Theme, "id">;
}

export function toThemeFile(theme: Theme): ThemeFile {
  const { id: _id, ...rest } = theme;
  return { cerberus: "theme", version: 1, theme: rest };
}

/** The theme in a file's text, or why it could not be read. */
export function fromThemeFile(text: string): ReadTheme {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file is not a Cerberus theme: it could not be read." };
  }
  if (typeof parsed !== "object" || parsed === null) return { ok: false, error: "That file is not a Cerberus theme." };
  const file = parsed as Record<string, unknown>;
  if (file.cerberus !== "theme" || typeof file.theme !== "object" || file.theme === null) {
    return { ok: false, error: "That file is not a Cerberus theme." };
  }
  if (typeof file.version === "number" && file.version > 1) {
    return { ok: false, error: "That theme was saved by a newer Cerberus than this one. Update Cerberus to use it." };
  }
  const read = readTheme(file.theme);
  // A file never says where in a list its theme belongs.
  return read.ok ? { ok: true, theme: { ...read.theme, id: "" } } : read;
}

/** "Long night" becomes "Long-night.cerberus-theme.json". */
export function themeFileName(theme: Pick<Theme, "name">): string {
  const base = theme.name
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${base || "theme"}.cerberus-theme.json`;
}

// ---- which look is chosen ----------------------------------------------------------------

/** What is saved on the PC about the look: which theme is on, and the ones made or brought in here. */
export interface LookState {
  chosen: string;
  own: Theme[];
}

/** How many themes of their own one PC keeps. */
export const MOST_OWN = 40;
