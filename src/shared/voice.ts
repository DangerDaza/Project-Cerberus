// Voices: reading a story aloud. What the server and the screen both go by:
// the kinds of voice service, what a picked voice is, and which words of a
// reply are said. Nothing here reaches a service; see src/server/voice.

import { drawnLabel, type Block } from "./blocks.ts";

/**
 * elevenlabs: ElevenLabs' own service.
 * google: the voices that come with Google's Gemini API.
 * openai: any address that answers the way OpenAI's speech address does. Voice
 *   programs that run on a PC (Kokoro, Chatterbox and others) answer that way.
 * pretend: no service at all. It hums in place of words, to try the screens with.
 */
export type VoiceKind = "elevenlabs" | "google" | "openai" | "pretend";

export const VOICE_KINDS: readonly VoiceKind[] = ["elevenlabs", "google", "openai", "pretend"];

export const VOICE_KIND_LABEL: Record<VoiceKind, string> = {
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
}

export const DEFAULT_VOICE_JOB: VoiceJob = { enabled: false, narrator: null, speed: 1 };

/** The speeds the screen offers. Sound is slowed or hurried by the browser, so every service takes them. */
export const VOICE_SPEEDS: readonly number[] = [0.8, 0.9, 1, 1.1, 1.25, 1.5];

export interface VoicesView {
  job: VoiceJob;
  services: VoiceServiceInfo[];
  /** True when a press of Listen would be read: voices are on and the Narrator has a voice on a service that is still there. */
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

/** The model each kind is asked for when the service's own box is left empty. */
export const DEFAULT_VOICE_MODEL: Record<VoiceKind, string> = {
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

/** A speed kept inside what the screen offers. */
export function readSpeed(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 1;
  return Math.min(2, Math.max(0.5, Math.round(n * 100) / 100));
}
