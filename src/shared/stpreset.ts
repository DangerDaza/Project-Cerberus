// Reading a SillyTavern preset file (the "chat completion" kind) and turning
// it into one of ours.
//
// A SillyTavern preset is a list of blocks of text, an order for them, which
// are switched on, and where in the prompt each goes. Here the order of the
// prompt is fixed and the narrator's job is not a preset's to give, so a
// preset from there cannot be used as it is. What can be brought over is its
// taste: how it wants the story written. So each block that is switched on
// is shown to the person with a reason to keep it or to leave it, they tick
// what they want, and each block they keep becomes a patch of the new preset.
//
// The reasons are guesses from a block's own words and say so. Nothing is
// decided for the person, and nothing is sent anywhere: this runs where the
// file was opened.
//
// The file's layout is read as a format. No code or text of SillyTavern's or
// of any preset is in here.
//
// Pure: no server, no screen.

import { isPng } from "./stcard.ts";
import { whatBytesAre, whatItIs, whatTextIs } from "./stkind.ts";
import { marksLeft, withoutNotes } from "./stnotes.ts";
import { cleanPatches, cleanSampling, cleanSwitches, EMPTY_PRESET, PRESET_LIMITS, type PresetInput, type PresetPov, type PresetSpeech, type PresetTense, type Sampling } from "./presets.ts";

/** What becomes of a block unless the person says otherwise. */
export type StVerdict = "keep" | "covered" | "clash";

export interface StBlock {
  id: string;
  name: string;
  text: string;
  verdict: StVerdict;
  /** Why, in a sentence. */
  why: string;
}

export interface StRead {
  /** Blocks that are switched on and hold words, in the preset's own order. */
  blocks: StBlock[];
  /** How many more are in the file but switched off, or in no list of what is sent. */
  off: number;
  /** What else the file holds that does not come over, each a plain sentence. */
  left: string[];
  sampling: Sampling;
  pov: PresetPov;
  tense: PresetTense;
  speech: PresetSpeech;
  /** The switches of ours that the preset's own words ask for. */
  switches: string[];
}

interface RawPrompt {
  identifier?: unknown;
  name?: unknown;
  content?: unknown;
  role?: unknown;
  marker?: unknown;
  /** 1 for a block that is put inside the chat, `injection_depth` messages from its end. */
  injection_position?: unknown;
  injection_depth?: unknown;
  /** The kinds of request it goes with. All of them, when the list is empty. */
  injection_trigger?: unknown;
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => v !== null && typeof v === "object" && !Array.isArray(v);

const RULES: { verdict: StVerdict; why: string; test: (b: { name: string; text: string; role: string; id: string }) => boolean }[] = [
  {
    verdict: "clash",
    why: "It starts the AI's reply for it. Claude's newer models refuse a request that does that.",
    test: (b) => b.role === "assistant",
  },
  {
    verdict: "clash",
    why: "It argues with the AI's limits. Nothing of that kind is brought over.",
    test: (b) => /jail\s*break/i.test(b.name) || /jail\s*break/i.test(b.text),
  },
  {
    verdict: "clash",
    why: "It lays out how the AI should think before it writes. Here the AI's own thinking is used, set under Settings.",
    test: (b) => /chain[ _-]of[ _-]thought|\bcot\b/i.test(b.name) || /<think(ing)?>|chain[ _-]of[ _-]thought|step[- ]by[- ]step (plan|reasoning)/i.test(b.text),
  },
  {
    verdict: "clash",
    why: "It asks for web page markup in the reply. The story here is drawn from plain paragraphs, so the markup would show as text.",
    test: (b) => /<(div|span|table|style|img)\b|inline[_ ]html|font-family|```html/i.test(b.text),
  },
  {
    verdict: "clash",
    why: "It asks for a block of data with every reply. Here the app keeps track of the story itself.",
    test: (b) => /tracker|```json|json block|status (panel|block|window)|info ?board/i.test(b.name + "\n" + b.text),
  },
  {
    verdict: "clash",
    why: "It asks the AI to make up events or history as it goes. Here those come from the world's own record, so the two would pull apart.",
    test: (b) => /random[_ ]events?|plot twist|invent (new )?(history|backstory)|create.{0,20}new history/i.test(b.text),
  },
  {
    verdict: "covered",
    why: "It sets how long a reply is. That is under Settings, for the narrator.",
    test: (b) => /\b\d+\s*(to|-|–)\s*\d+\s*(words|paragraphs)\b|output[_ ]length|response length/i.test(b.name + "\n" + b.text),
  },
  {
    verdict: "covered",
    why: "It only sets who is \"you\" and the tense. That is read into the preset's own choice.",
    test: (b) => b.text.length < 700 && /\b(1st|2nd|3rd|first|second|third)[- ]person\b/i.test(b.name + "\n" + b.text),
  },
  {
    verdict: "covered",
    why: "It gives the AI its job: who it plays, and never to write for your character. The narrator here has its own rules for that, which can't be swapped.",
    test: (b) => b.id === "main" || b.id === "jailbreak" || b.id === "nsfw" || /main prompt/i.test(b.name) || /you are (the|a) (narrator|game ?master|dungeon ?master|storyteller)/i.test(b.text),
  },
  {
    verdict: "covered",
    why: "It keeps people from knowing what they were not there for. Here the app tracks who knows what and tells the narrator.",
    test: (b) => /omniscien|meta[- ]?knowledge|cannot know|zero knowledge/i.test(b.text) && b.text.length < 900,
  },
];

function judge(b: { name: string; text: string; role: string; id: string }): { verdict: StVerdict; why: string } {
  for (const rule of RULES) if (rule.test(b)) return { verdict: rule.verdict, why: rule.why };
  return { verdict: "keep", why: "It reads as a note on how to write, so it can come over as it is." };
}

function povOf(blocks: StBlock[]): { pov: PresetPov; tense: PresetTense } {
  let pov: PresetPov = "";
  let tense: PresetTense = "";
  for (const b of blocks) {
    const both = `${b.name}\n${b.text}`;
    if (b.text.length >= 700) continue;
    if (/\b(2nd|second)[- ]person\b/i.test(both)) pov = "second";
    else if (/\b(3rd|third)[- ]person\b/i.test(both)) pov = "third";
    else continue;
    if (/\bpast\b/i.test(b.text)) tense = "past";
    else if (/\bpresent\b/i.test(b.text)) tense = "present";
  }
  return { pov, tense };
}

/** What in a preset's words asks for one of our switches. Guesses, shown to the person before anything is kept. */
const ASKS: { id: string; test: RegExp }[] = [
  { id: "noEcho", test: /\b(echo|parrot)|(repeat|rephrase|restate|summari[sz]e).{0,40}(\{\{user\}\}|user'?s?|player)/i },
  { id: "oneMove", test: /one (primary |main )?action|1 (max )?(primary )?action|single action per/i },
  { id: "slow", test: /do[ _]not[ _]rush|slow[- ]burn|don'?t rush/i },
  { id: "describeOnce", test: /habituat|re-?descri|describe.{0,40}only once/i },
  { id: "newPeople", test: /head[- ]to[- ]toe|new[ _]npc|npc[ _](introduction|creation|generation)/i },
  { id: "literal", test: /simile|metaphor|purple[ _]prose|poetic/i },
  { id: "bodies", test: /micro-?expression|show,? don'?t tell|physical cues/i },
  { id: "flow", test: /flowing prose|fluid.{0,30}(paragraph|prose)|varied sentence/i },
  { id: "voices", test: /vocal[ _]quirk|distinct (voice|speech)|speech[ _](style|pattern)/i },
  { id: "actionBreaks", test: /action[ _]break|break[ _]up[ _]dialogue/i },
  { id: "sounds", test: /slurred|vocali[sz]ation|onomatopoeia/i },
  { id: "civil", test: /aggression.{0,30}(low|earned)|unearned|toned[ _]down/i },
];

function asksOf(blocks: StBlock[]): { switches: string[]; speech: PresetSpeech } {
  const all = blocks.map((b) => `${b.name}\n${b.text}`).join("\n");
  return {
    switches: cleanSwitches(ASKS.filter((a) => a.test.test(all)).map((a) => a.id)),
    speech: /(increase|more).{0,30}dialogue|dialogue[ _]ratio/i.test(all) ? "much" : "",
  };
}

// ---- the blocks of a file, and their order ------------------------------------------------

/** The blocks every preset has, with whether they are on in one that gives no order of its own. */
const USUAL: readonly { identifier: string; enabled: boolean }[] = [
  { identifier: "main", enabled: true },
  { identifier: "enhanceDefinitions", enabled: false },
  { identifier: "nsfw", enabled: true },
  { identifier: "jailbreak", enabled: true },
];

/** Whose order counts: the one every character shares, and before it was kept there, the one for nobody in particular. */
const EVERYONE = [100001, 100000];

/** The three texts of a preset from before there were blocks, as blocks. */
const OLDEST = [
  { field: "main_prompt", on: null, identifier: "main", name: "Main prompt" },
  { field: "nsfw_prompt", on: "nsfw_toggle", identifier: "nsfw", name: "Second prompt" },
  { field: "jailbreak_prompt", on: "jailbreak_system", identifier: "jailbreak", name: "Last instructions" },
] as const;

function orderIn(v: unknown): unknown[] | null {
  if (!Array.isArray(v)) return null;
  // The prompt list exported by itself has one order, and it stands there bare.
  if (v.some((o) => isRec(o) && typeof o.identifier === "string")) return v;
  const orders = v.filter((o): o is { character_id?: unknown; order: unknown[] } => isRec(o) && Array.isArray(o.order));
  const found = EVERYONE.map((id) => orders.find((o) => Number(o.character_id) === id)).find((o) => o) ?? orders.at(-1);
  return found && found.order.length > 0 ? found.order : null;
}

function blocksOf(file: Rec): { prompts: RawPrompt[]; order: unknown[] } | null {
  // SillyTavern can save a preset whole, or only its list of prompts, which then stands under "data".
  const at = !Array.isArray(file.prompts) && isRec(file.data) && Array.isArray(file.data.prompts) ? file.data : file;
  if (Array.isArray(at.prompts)) return { prompts: at.prompts.filter(isRec), order: orderIn(at.prompt_order) ?? [...USUAL] };
  const old = OLDEST.filter((o) => typeof file[o.field] === "string");
  if (old.length === 0) return null;
  return {
    prompts: old.map((o) => ({ identifier: o.identifier, name: o.name, content: file[o.field] })),
    order: old.map((o) => ({ identifier: o.identifier, enabled: o.on === null || file[o.on] !== false })),
  };
}

// ---- words one block sets and another uses --------------------------------------------------

/** The most that is put in for one mark, for all of a file's marks together, and how deep one may stand inside another. */
const VARS = { one: 20_000, all: 1_000_000, deep: 20 } as const;

/**
 * Many presets keep their words in one block ({{setvar::tone::Dry.}}) and
 * use them in another ({{getvar::tone}}). Sent as written neither says
 * anything, so the words are put where they are used, in the order the
 * blocks are sent in. A mark for words nobody set stays as it is.
 */
function withVariables(text: string, vars: Map<string, string>, room: { left: number }): string {
  const fill = (inside: string): string => {
    const m = /^\s*(set|add|get)(?:global)?var::([^:]{1,100})(?:::([^]*))?$/i.exec(inside);
    if (!m) return `{{${inside}}}`;
    const what = m[1]!.toLowerCase();
    const name = m[2]!.trim();
    if (what === "get") {
      const words = vars.get(name);
      if (words === undefined || words.length > room.left) return `{{${inside}}}`;
      room.left -= words.length;
      return words;
    }
    const words = `${what === "add" ? (vars.get(name) ?? "") : ""}${m[3] ?? ""}`.slice(0, VARS.one);
    if (words.length > room.left) return `{{${inside}}}`;
    room.left -= words.length;
    vars.set(name, words);
    return "";
  };
  if (!/var::/i.test(text)) return text;
  // One walk: what stands before each open mark waits until that mark is closed.
  const waiting: string[] = [];
  let out = "";
  for (const piece of text.split(/(\{\{|\}\})/)) {
    if (piece === "{{") {
      if (waiting.length === VARS.deep) return text;
      waiting.push(out);
      out = "";
    } else if (piece === "}}" && waiting.length > 0) out = waiting.pop()! + fill(out);
    else out += piece;
  }
  while (waiting.length > 0) out = `${waiting.pop()!}{{${out}`;
  return out;
}

// ---- what is said about a block ---------------------------------------------------------------

const ONLY_FOR: Record<string, string> = {
  continue: "a reply is carried on",
  regenerate: "a reply is written again",
  swipe: "another version of a reply is asked for",
  impersonate: "the AI writes your part",
  quiet: "something is asked behind the chat",
};

const and = (words: string[]): string => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words.at(-1)!}`);

function verdictOn(block: { id: string; name: string; text: string; role: string }, raw: RawPrompt): { verdict: StVerdict; why: string } {
  const words = plainMacros(block.text);
  if (!words.replace(/\{\{[^{}]*\}\}/g, "").trim()) {
    return { verdict: "covered", why: "It holds nothing but marks that only SillyTavern fills in, so it has no words to bring over." };
  }
  const found = judge(block);
  const kinds = Array.isArray(raw.injection_trigger) ? raw.injection_trigger.filter((t): t is string => typeof t === "string") : [];
  if (found.verdict === "keep" && kinds.length > 0 && !kinds.includes("normal")) {
    return { verdict: "covered", why: `SillyTavern sends it only when ${and(kinds.map((k) => ONLY_FOR[k] ?? k))}. Here it would go with every reply.` };
  }
  const more: string[] = [];
  if (raw.injection_position === 1) {
    const deep = Number(raw.injection_depth) || 0;
    more.push(`In SillyTavern it sits inside the chat, ${deep === 0 ? "at its very end" : `${deep} ${deep === 1 ? "message" : "messages"} from the end`}. Here it goes with the rest of the preset.`);
  }
  const marks = marksLeft(words);
  if (marks.length > 0) more.push(`It holds marks only SillyTavern fills in (${marks.slice(0, 6).join(" ")}${marks.length > 6 ? " and more" : ""}), which would be sent as written, so reword it.`);
  return { verdict: found.verdict, why: [found.why, ...more].join(" ") };
}

/** What a file holds besides its blocks, and does not come over. Nothing of a connection is read, let alone said: such a file can hold a password. */
function leftOf(file: Rec): string[] {
  const out: string[] = [];
  const numbers = [
    ["frequency_penalty", "frequency penalty"],
    ["presence_penalty", "presence penalty"],
    ["top_a", "Top A"],
  ].flatMap(([key, name]) => (Number(file[key!]) ? [`${name} ${Number(file[key!])}`] : []));
  if (numbers.length > 0) out.push(`Cerberus has no place for ${numbers.length === 1 ? "one of the file's numbers" : "some of the file's numbers"}: ${numbers.join(", ")}.`);
  if (typeof file.assistant_prefill === "string" && file.assistant_prefill.trim()) out.push("The words the file starts every reply with are left out. Claude's newer models refuse a request that does that.");
  const scripts = isRec(file.extensions) && Array.isArray(file.extensions.regex_scripts) ? file.extensions.regex_scripts.length : 0;
  if (scripts > 0) out.push(`The file carries ${scripts} regex ${scripts === 1 ? "script" : "scripts"}. Cerberus runs no scripts, so ${scripts === 1 ? "it is" : "they are"} left out.`);
  if ("openai_max_context" in file || "openai_max_tokens" in file || "chat_completion_source" in file) {
    out.push("Which AI is used, how long a reply may be and how much of the story it is sent are settings of Cerberus itself, and stay as they are. So do the lines SillyTavern sends to start a chat or to carry a reply on.");
  }
  return out;
}

/** What a SillyTavern preset holds, or null when the file is not one. Never throws. */
export function readStPreset(parsed: unknown): StRead | null {
  if (!isRec(parsed)) return null;
  const file = parsed;
  const found = blocksOf(file);
  if (!found) return null;

  const byId = new Map<string, RawPrompt>();
  for (const p of found.prompts) if (typeof p.identifier === "string") byId.set(p.identifier, p);
  const textOf = (raw: RawPrompt): string => (typeof raw.content === "string" ? withoutNotes(raw.content.replace(/\r\n/g, "\n")).trim() : "");

  const blocks: StBlock[] = [];
  const listed = new Set<string>();
  const vars = new Map<string, string>();
  const room = { left: VARS.all };
  let off = 0;
  for (const entry of found.order) {
    if (!isRec(entry) || typeof entry.identifier !== "string" || listed.has(entry.identifier)) continue;
    const raw = byId.get(entry.identifier);
    listed.add(entry.identifier);
    if (!raw || raw.marker === true) continue;
    const written = textOf(raw);
    if (!written) continue;
    if (entry.enabled !== true) {
      off++;
      continue;
    }
    const block = {
      id: entry.identifier,
      name: (typeof raw.name === "string" ? raw.name : "").trim().slice(0, 120) || "Unnamed",
      text: withVariables(written, vars, room).trim(),
      role: typeof raw.role === "string" ? raw.role : "system",
    };
    if (!block.text) {
      blocks.push({ id: block.id, name: block.name, text: written, verdict: "covered", why: "It only sets words that other blocks use. They have been put in where they are used." });
      continue;
    }
    blocks.push({ id: block.id, name: block.name, text: block.text, ...verdictOn(block, raw) });
  }
  // A block that is in the file and in no order is one SillyTavern does not send either.
  for (const [id, raw] of byId) if (!listed.has(id) && raw.marker !== true && textOf(raw)) off++;
  if (blocks.length === 0 && off === 0) return null;

  return {
    blocks,
    off,
    left: leftOf(file),
    sampling: cleanSampling({
      temperature: file.temperature,
      topP: file.top_p,
      // There, 0 means "not used" for these three, and 1 for the last.
      topK: Number(file.top_k) > 0 ? file.top_k : null,
      minP: Number(file.min_p) > 0 ? file.min_p : null,
      repeatPenalty: Number(file.repetition_penalty) > 0 && Number(file.repetition_penalty) !== 1 ? file.repetition_penalty : null,
    }),
    ...povOf(blocks),
    ...asksOf(blocks),
  };
}

export const PRESET_FILE_BYTES = 20_000_000;

/** A file someone chose for a preset, parsed, or why it can't be. */
export function openPresetFile(bytes: Uint8Array): { ok: true; parsed: unknown } | { ok: false; why: string } {
  if (bytes.length > PRESET_FILE_BYTES) return { ok: false, why: "That file is too large to be a preset." };
  const notText = whatBytesAre(bytes);
  if (notText) return { ok: false, why: notText };
  if (isPng(bytes)) return { ok: false, why: "That file is a picture. A preset is a .json file. If it is a character's picture, it is brought in on a world's Characters page." };
  const text = new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
  try {
    return { ok: true, parsed: JSON.parse(text) };
  } catch {
    return { ok: false, why: whatTextIs(text, "preset") ?? "That file could not be read. A preset is a .json file." };
  }
}

/** Why a file that could be opened is no preset. */
export function whyNoPreset(parsed: unknown): string {
  if (isRec(parsed) && blocksOf(parsed)) return "That file is a SillyTavern preset, but none of its blocks holds any words, so there is nothing to bring over.";
  return whatItIs(parsed, "preset") ?? "That file is neither a Cerberus preset nor a SillyTavern chat preset.";
}

/** The words SillyTavern swaps for names, put into words the narrator here understands. */
export function plainMacros(text: string): string {
  const named = text
    .replace(/\{\{\s*user\s*\}\}|<USER>/gi, "the player's character")
    .replace(/\{\{\s*char(IfNotGroup)?\s*\}\}|<BOT>|<CHAR>|<CHARIFNOTGROUP>/gi, "the person speaking");
  return withoutNotes(named)
    .replace(/\{\{\s*(trim|noop)\s*\}\}/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Why a piece of text would pull against the app, or "" when nothing in it looks like it would. A guess from its words. */
export function clashOf(text: string): string {
  const found = judge({ name: "", text, role: "user", id: "" });
  return found.verdict === "keep" ? "" : found.why;
}

/**
 * One of our presets, made from the blocks the person kept. Each block comes
 * over as a patch of its own, under its own name, so that one can be switched
 * off, reworded or thrown out later without touching the rest. `cut` is how
 * many of them were too long to keep whole, and `dropped` how many there was
 * no room for at all.
 */
export function presetFromSt(
  read: StRead,
  keepIds: readonly string[],
  name: string,
  /** "direct" brings the blocks over with no panel: nothing but them is sent, and no switch is flipped. */
  panel: "standard" | "direct" = "standard",
): { preset: PresetInput; cut: number; dropped: number } {
  const keep = new Set(keepIds);
  const kept = read.blocks.filter((b) => keep.has(b.id)).map((b) => ({ name: b.name, text: plainMacros(b.text) })).filter((b) => b.text);
  const fit = kept.slice(0, PRESET_LIMITS.patches);
  return {
    preset: {
      ...EMPTY_PRESET,
      name: name.trim().slice(0, PRESET_LIMITS.name),
      about: "Brought over from a SillyTavern preset.",
      panel,
      ...(panel === "standard" ? { pov: read.pov, tense: read.tense, speech: read.speech, switches: read.switches } : {}),
      patches: cleanPatches(fit.map((b) => ({ name: b.name, text: b.text, on: true, where: "style" }))),
      sampling: read.sampling,
    },
    cut: fit.filter((b) => b.text.length > PRESET_LIMITS.patch).length,
    dropped: kept.length - fit.length,
  };
}
