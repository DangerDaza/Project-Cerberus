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

import { withoutNotes } from "./stnotes.ts";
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
  /** How many more are in the file but switched off. */
  off: number;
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
}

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

/** What a SillyTavern preset holds, or null when the file is not one. Never throws. */
export function readStPreset(parsed: unknown): StRead | null {
  if (!parsed || typeof parsed !== "object") return null;
  const file = parsed as Record<string, unknown>;
  if (!Array.isArray(file.prompts) || !Array.isArray(file.prompt_order)) return null;

  const byId = new Map<string, RawPrompt>();
  for (const p of file.prompts as RawPrompt[]) {
    if (p && typeof p === "object" && typeof p.identifier === "string") byId.set(p.identifier, p);
  }
  // The order every chat uses is the last one written; an older one for a single character may sit before it.
  const orders = (file.prompt_order as unknown[]).filter((o): o is { order: unknown[] } => !!o && typeof o === "object" && Array.isArray((o as { order?: unknown }).order));
  const order = orders.at(-1)?.order ?? [];

  const blocks: StBlock[] = [];
  let off = 0;
  for (const entry of order) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as { identifier?: unknown; enabled?: unknown };
    const raw = typeof e.identifier === "string" ? byId.get(e.identifier) : undefined;
    if (!raw || raw.marker === true) continue;
    const text = typeof raw.content === "string" ? raw.content.replace(/\r\n/g, "\n").trim() : "";
    if (!text) continue;
    if (e.enabled !== true) {
      off++;
      continue;
    }
    const block = {
      id: String(e.identifier),
      name: (typeof raw.name === "string" ? raw.name : "").trim().slice(0, 120) || "Unnamed",
      text,
      role: typeof raw.role === "string" ? raw.role : "system",
    };
    blocks.push({ id: block.id, name: block.name, text: block.text, ...judge(block) });
  }
  if (blocks.length === 0 && off === 0) return null;

  return {
    blocks,
    off,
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

/** The words SillyTavern swaps for names, put into words the narrator here understands. */
export function plainMacros(text: string): string {
  const named = text
    .replace(/\{\{\s*user\s*\}\}|<USER>/gi, "the player's character")
    .replace(/\{\{\s*char\s*\}\}|<BOT>/gi, "the person speaking");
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
