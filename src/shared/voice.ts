// Voices: reading a story aloud. What the server and the screen both go by:
// the kinds of voice service, what a picked voice is, and which words of a
// reply are said. Nothing here reaches a service; see src/server/voice.

import { drawnLabel, parseBlocks, type Block } from "./blocks.ts";

/**
 * builtin: no service at all, and a real voice: a small model that Cerberus
 *   runs itself, on this PC. No key, no cost, and nothing leaves the PC. Its
 *   files are fetched once, when someone presses the button for it.
 * elevenlabs: ElevenLabs' own service.
 * google: the voices that come with Google's Gemini API.
 * openai: any address that answers the way OpenAI's speech address does. Voice
 *   programs that run on a PC (Kokoro, Chatterbox and others) answer that way.
 * pretend: no service at all. It hums in place of words, to try the screens with.
 */
export type VoiceKind = "builtin" | "elevenlabs" | "google" | "openai" | "pretend";

export const VOICE_KINDS: readonly VoiceKind[] = ["builtin", "elevenlabs", "google", "openai", "pretend"];

export const VOICE_KIND_LABEL: Record<VoiceKind, string> = {
  builtin: "Cerberus's own voice",
  elevenlabs: "ElevenLabs",
  google: "Google's Gemini voices",
  openai: "A voice program or service that answers the OpenAI way",
  pretend: "A pretend voice",
};

/** A voice service as the screen may see it. Its key never leaves the server. */
export interface VoiceServiceInfo {
  id: number;
  name: string;
  kind: VoiceKind;
  /** Where it answers. Empty for a service's own address, and always empty on another device than the PC. */
  baseUrl: string;
  hasKey: boolean;
  /** The last letters of the key. Empty on another device than the PC. */
  keyHint: string;
  /** The model it reads with. Empty for the one Cerberus asks for by itself. */
  model: string;
}

export interface VoiceServiceInput {
  name: string;
  kind: VoiceKind;
  baseUrl: string;
  /** Left empty when changing a service, the saved key is kept. */
  apiKey?: string;
  model: string;
}

/** One voice of one service, as picked for the Narrator or for a person. */
export interface VoicePick {
  /** Which voice service, by its number on this PC. */
  service: number;
  /** The voice as that service names it. */
  voice: string;
  /** What to call it on screen. */
  label: string;
}

export interface VoiceJob {
  /** Off until someone switches it on. Off, nothing of a story is ever sent to a voice service. */
  enabled: boolean;
  /** Reads narration, and the lines of anyone who has no voice of their own. */
  narrator: VoicePick | null;
  /** How fast it is played. 1 is as the service made it. */
  speed: number;
  /**
   * A new reply is read by itself once it is written, on the screen that
   * asked for it. Off until someone switches it on: on, a story's words go to
   * the voice service without a press for each reply.
   */
  auto: boolean;
  /** The most that is read by itself in one visit, in letters. 0 is no limit. A press of play is never held to it. */
  autoLimit: number;
  /** A press of play reads on past the end of a reply, through the replies after it. Off until someone switches it on. */
  readOn: boolean;
}

/** How much may be read by itself in one visit, in letters, as the screen offers it. 0 is no limit. */
export const AUTO_LIMITS: readonly number[] = [5_000, 20_000, 50_000, 150_000, 0];
export const DEFAULT_AUTO_LIMIT = 20_000;
/** About how many letters a voice says in a minute. Only ever used to put a limit into words. */
export const LETTERS_A_MINUTE = 900;

export const DEFAULT_VOICE_JOB: VoiceJob = { enabled: false, narrator: null, speed: 1, auto: false, autoLimit: DEFAULT_AUTO_LIMIT, readOn: false };

/** The speeds the screen offers. Sound is slowed or hurried by the browser, so every service takes them. */
export const VOICE_SPEEDS: readonly number[] = [0.8, 0.9, 1, 1.1, 1.25, 1.5];

/** How Cerberus's own voice stands on this PC. */
export interface BuiltinVoiceStatus {
  /** Whether the program that runs it came with this copy of Cerberus. */
  installed: boolean;
  /** Whether its files are on this PC. */
  downloaded: boolean;
  /** About how much is fetched, in megabytes. */
  megabytes: number;
  /** While its files are being fetched: how far that has got, in bytes. Null otherwise. */
  fetching: { loaded: number; total: number } | null;
  /** Why the last fetch did not work, in a sentence. Empty otherwise. */
  error: string;
}

/** What having Cerberus's own voice read one sentence found. */
export interface BuiltinTryResult {
  ok: boolean;
  /** How long the reading took to make, in thousandths of a second. */
  ms: number;
  /** How long what it made lasts when played. */
  soundMs: number;
  /** False when the voice had to be started first, which only the first reading pays for. */
  warm: boolean;
  /** Why it did not work, in a sentence. Empty when it did. */
  error: string;
}

export interface VoicesView {
  job: VoiceJob;
  services: VoiceServiceInfo[];
  /** Cerberus's own voice, whether or not anyone has asked for it. */
  builtin: BuiltinVoiceStatus;
  /** True when a press of play would be read: voices are on and the Narrator has a voice on a service that is still there. */
  ready: boolean;
  /** When voices are on but nothing can be read yet: what is missing, in a sentence. Otherwise empty. */
  missing: string;
}

/** A voice a service offers. */
export interface VoiceOption {
  id: string;
  name: string;
  /** A few words on how it sounds, when the service says. */
  about: string;
  /** True for a voice the person made themselves and the service keeps for them. Such voices are listed first. */
  custom?: boolean;
}

/**
 * A custom voice: one the person made themselves, which Google keeps for them. It is made from a written
 * description, or from a recording of someone who agreed to it. Google keeps
 * each for a year and has room for a fixed number of them.
 */
export interface CustomVoice {
  /** The voice as Google names it. */
  id: string;
  /** What the person called it. */
  name: string;
  /** How it was made. Empty when Google does not say. */
  how: "described" | "recorded" | "";
  /** When Google stops keeping it, as a date and time. Empty when Google does not say. */
  expires: string;
}

/** The custom voices on one Google voice service. */
export interface CustomVoicesView {
  voices: CustomVoice[];
  /** How many Google keeps at most. */
  most: number;
}

/** A voice just made, with the sample Google sent along, when it sent one. */
export interface MadeVoice {
  voice: CustomVoice;
  /** Sound to hear the voice by, as text a page can turn back into sound. Null when Google sent none. */
  sample: { kind: string; data: string } | null;
}

/** How many custom voices Google keeps for one key's project. */
export const CUSTOM_VOICES_MOST = 200;
/** The longest description a voice is made from, in letters. Google asks for a sentence or two. */
export const CUSTOM_VOICE_DESCRIPTION_MAX = 1000;
/** The longest name a custom voice is given. */
export const CUSTOM_VOICE_NAME_MAX = 80;
/** A recording a voice is made from: no shorter and no longer than this, in seconds. Google's own bounds. */
export const CUSTOM_VOICE_SAMPLE_SECONDS = { least: 10, most: 30 } as const;
/**
 * The sentence the person recorded says aloud, in their own voice, before
 * Google makes a voice from a recording of them. The words are Google's and
 * are said exactly: Google checks that the same person says both.
 */
export const CUSTOM_VOICE_CONSENT = "I am the owner of this voice and I consent to Google using this voice to create a synthetic voice model.";

/** Whether a voice's name, as Google gives it, is a custom voice and not one that comes with the service. */
export function isCustomVoiceId(id: string): boolean {
  return /^voice_[^\s/?#]{1,190}$/.test(id);
}

/** What trying a voice service found. Trying costs nothing: no words are read. */
export interface VoiceTestResult {
  ok: boolean;
  ms: number;
  /** How many voices it offers, when it could say. */
  voices: number;
  /** Why it did not work, in a sentence. */
  error: string;
}

/** Each person's own voice in one world, by the person's number. */
export type PersonVoices = Record<string, VoicePick>;

/**
 * The one sentence "Hear it" reads. It is fixed here so that trying a voice
 * can never send anything of a story, a note or a person to a service.
 */
export const SAMPLE_LINE = "The rain has stopped. Somewhere below, a door closes, and the house is quiet again.";

/** The voices that come with Google's Gemini API, each with the word Google gives for how it sounds. */
export const GOOGLE_VOICES: readonly VoiceOption[] = (
  [
    ["Zephyr", "Bright"],
    ["Puck", "Upbeat"],
    ["Charon", "Informative"],
    ["Kore", "Firm"],
    ["Fenrir", "Excitable"],
    ["Leda", "Youthful"],
    ["Orus", "Firm"],
    ["Aoede", "Breezy"],
    ["Callirrhoe", "Easy-going"],
    ["Autonoe", "Bright"],
    ["Enceladus", "Breathy"],
    ["Iapetus", "Clear"],
    ["Umbriel", "Easy-going"],
    ["Algieba", "Smooth"],
    ["Despina", "Smooth"],
    ["Erinome", "Clear"],
    ["Algenib", "Gravelly"],
    ["Rasalgethi", "Informative"],
    ["Laomedeia", "Upbeat"],
    ["Achernar", "Soft"],
    ["Alnilam", "Firm"],
    ["Schedar", "Even"],
    ["Gacrux", "Mature"],
    ["Pulcherrima", "Forward"],
    ["Achird", "Friendly"],
    ["Zubenelgenubi", "Casual"],
    ["Sadachbia", "Lively"],
    ["Sadaltager", "Knowledgeable"],
    ["Sulafat", "Warm"],
    ["Vindemiatrix", "Gentle"],
  ] as const
).map(([name, about]) => ({ id: name, name, about }));

/** The pretend voice hums at three heights, so that two speakers can be told apart by ear. */
export const PRETEND_VOICES: readonly VoiceOption[] = [
  { id: "low", name: "Low hum", about: "Hums in place of words" },
  { id: "middle", name: "Middle hum", about: "Hums in place of words" },
  { id: "high", name: "High hum", about: "Hums in place of words" },
];

/**
 * The voices of Cerberus's own voice, by the names its model gives them. Its
 * makers describe none of them, so they are told apart by number.
 */
export const BUILTIN_VOICES: readonly VoiceOption[] = [
  ...[1, 2, 3, 4, 5].map((n) => ({ id: `F${n}`, name: `Woman ${n}`, about: "" })),
  ...[1, 2, 3, 4, 5].map((n) => ({ id: `M${n}`, name: `Man ${n}`, about: "" })),
];

/**
 * The longest piece Cerberus's own voice is handed in one go, in letters. Far
 * shorter than a service's: its model was made for a few sentences at a time,
 * and a short piece is ready sooner on a PC with no graphics card to help.
 */
export const BUILTIN_PIECE_MAX = 300;

/** The model each kind is asked for when the service's own box is left empty. */
export const DEFAULT_VOICE_MODEL: Record<VoiceKind, string> = {
  builtin: "",
  // ElevenLabs picks its own when none is named.
  elevenlabs: "",
  google: "gemini-3.8-flash-tts",
  // Most voice programs take this name whatever model they run.
  openai: "tts-1",
  pretend: "",
};

// ---- which words are said --------------------------------------------------------

/** The longest piece handed to a voice service in one go, in letters. Every service takes this much. */
export const PIECE_MAX = 1800;

/**
 * A paragraph as it is said aloud: the marks for emphasis taken off, and
 * nothing else changed. Empty when there is no word or number in it.
 */
export function spokenText(text: string): string {
  const plain = text
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/[*_`#]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /[\p{L}\p{N}]/u.test(plain) ? plain : "";
}

/**
 * Cuts what is said into pieces a service takes in one go. A piece ends where
 * a sentence does whenever it can, so no voice stops for breath mid-sentence.
 */
export function piecesOf(spoken: string, max = PIECE_MAX): string[] {
  const text = spoken.trim();
  if (!text) return [];
  if (text.length <= max) return [text];
  const sentences = text.match(/[^.!?…]+(?:[.!?…]+["”'’)\]]*|$)\s*/g) ?? [text];
  const pieces: string[] = [];
  let piece = "";
  const push = (): void => {
    if (piece.trim()) pieces.push(piece.trim());
    piece = "";
  };
  for (const sentence of sentences) {
    if (piece.length + sentence.length <= max) {
      piece += sentence;
      continue;
    }
    push();
    if (sentence.length <= max) {
      piece = sentence;
      continue;
    }
    // One sentence longer than a piece: cut it between words.
    let rest = sentence;
    while (rest.length > max) {
      const space = rest.lastIndexOf(" ", max);
      const cut = space > max / 2 ? space : max;
      pieces.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut);
    }
    piece = rest;
  }
  push();
  return pieces;
}

/**
 * What is said for one paragraph of a reply. Something written inside the
 * story (a message, a letter, a note, a sign) is said the way the screen
 * shows it: the few words that say what it is, then its own words.
 */
export function saidOf(block: Block): string {
  if (block.type !== "drawn") return spokenText(block.text);
  const words = spokenText(block.text);
  return words ? `${drawnLabel(block)}. ${words}` : "";
}

/**
 * The paragraphs that are read when someone asks to listen from one of them:
 * that paragraph and every one after it to the end of the reply, leaving out
 * any with nothing to say. Answers with their places in the list of blocks.
 */
export function readFrom(blocks: readonly Block[], from: number): number[] {
  const out: number[] = [];
  for (let i = Math.max(0, from); i < blocks.length; i++) {
    if (saidOf(blocks[i]!)) out.push(i);
  }
  return out;
}

/** A picked voice as it came in from outside, or null when it is not one. */
export function readPick(value: unknown): VoicePick | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const service = v.service;
  const voice = typeof v.voice === "string" ? v.voice.trim() : "";
  const label = typeof v.label === "string" ? v.label.trim() : "";
  if (typeof service !== "number" || !Number.isInteger(service) || service <= 0) return null;
  if (!voice || voice.length > 200 || label.length > 200) return null;
  return { service, voice, label: label || voice };
}

/** A limit on reading by itself as it came in from outside: one the screen offers, or the usual one. */
export function readAutoLimit(value: unknown): number {
  return typeof value === "number" && AUTO_LIMITS.includes(value) ? value : DEFAULT_AUTO_LIMIT;
}

/** How many letters go to a voice service when these paragraphs of a reply are read. */
export function lettersOf(blocks: readonly Block[], which: readonly number[]): number {
  let letters = 0;
  for (const i of which) {
    const block = blocks[i];
    if (block) letters += saidOf(block).length;
  }
  return letters;
}

/** Whether that many letters more may still be read by itself in a visit that has already read `spent`. */
export function withinLimit(spent: number, letters: number, limit: number): boolean {
  return limit <= 0 || spent + letters <= limit;
}

/** A reply a screen asked for: which reply, and which version of it. */
export interface AskedReply {
  messageId: number;
  variantId: number;
  /** The reply it began with, when the narrator stopped there for a roll and went on by itself. The two are read as one. */
  from?: number;
}

/** As much of a story's line as reading aloud needs to know. */
export interface ReadableMessage {
  id: number;
  role: string;
  text: string;
  variant: { id: number; status: string } | null;
}

/**
 * Whether the reply a screen asked for is now to be read by itself.
 *
 * "wait": it is still being written. "read": it is written, whole, and still
 * the version on screen. "leave": anything else, and then it is never read by
 * itself: it was stopped, it failed, another version is showing, or it is
 * gone again.
 */
export function readsByItself(asked: AskedReply | null, messages: readonly ReadableMessage[], busy: boolean): "wait" | "read" | "leave" {
  if (!asked) return "leave";
  if (busy) return "wait";
  const message = messages.find((m) => m.id === asked.messageId);
  if (!message || message.role !== "narrator" || message.variant?.id !== asked.variantId) return "leave";
  if (message.variant.status === "writing") return "wait";
  return message.variant.status === "done" && message.text.trim() ? "read" : "leave";
}

/**
 * The reply that is read after this one when reading goes on: the next thing
 * the narrator wrote that is finished and has something to say. What the
 * player typed, a roll of the dice and a scene's opening line are passed
 * over, as they are never read. Null at the story's newest words, and when
 * the reply itself is no longer in the story.
 */
export function replyAfter(messages: readonly ReadableMessage[], after: number, knownNames: readonly string[]): { messageId: number; blocks: number[] } | null {
  const at = messages.findIndex((m) => m.id === after);
  if (at < 0) return null;
  for (let i = at + 1; i < messages.length; i++) {
    const m = messages[i]!;
    if (m.role !== "narrator" || !m.text.trim()) continue;
    if (m.variant && (m.variant.status === "writing" || m.variant.status === "failed")) continue;
    const blocks = readFrom(parseBlocks(m.text, { knownNames }), 0);
    if (blocks.length > 0) return { messageId: m.id, blocks };
  }
  return null;
}

/** A speed kept inside what the screen offers. */
export function readSpeed(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 1;
  return Math.min(2, Math.max(0.5, Math.round(n * 100) / 100));
}
