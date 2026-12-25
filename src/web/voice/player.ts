// The one thing on the page that makes sound.
//
// It reads a reply a paragraph at a time: while one paragraph plays, the next
// is fetched, so there is no wait between them and never more than one
// request out. It stops at once when told to. A piece that fails ends the
// reading with a sentence; nothing is ever asked for twice by itself.
//
// Everything that shows what is being read watches this, so two places can
// never disagree, and starting one reading always ends the other.

import type { VoicePick } from "../../shared/voice.ts";
import { messageOf } from "../api.ts";
import { voiceApi, type Heard } from "./api.ts";

export interface Reading {
  /** A story's reply being read, a voice being tried, or nothing. */
  what: "story" | "sample" | null;
  /** The reply being read. */
  messageId: number | null;
  /** The paragraph that is playing, or that is being fetched to start with. */
  block: number | null;
  /** The voice being tried, as "service:voice". */
  sample: string | null;
  /** Why the last reading ended early, in a sentence. It stays until dismissed or until the next reading starts. */
  error: string | null;
}

const IDLE: Reading = { what: null, messageId: null, block: null, sample: null, error: null };

let now: Reading = IDLE;
const listeners = new Set<() => void>();

function set(next: Reading): void {
  now = next;
  for (const listener of listeners) listener();
}

interface Session {
  alive: boolean;
  abort: AbortController;
  urls: string[];
}

let session: Session | null = null;
let audio: HTMLAudioElement | null = null;
let silence: string | null = null;

function element(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio();
    audio.preload = "auto";
  }
  return audio;
}

/** A twentieth of a second of nothing, as a sound file. */
function silentUrl(): string {
  if (silence) return silence;
  const samples = 400;
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string): void => {
    for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i);
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 16000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples * 2, true);
  silence = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
  return silence;
}

/**
 * A browser lets a page make sound only after a press. The sound itself
 * arrives a moment later, so the press plays a moment of nothing first: after
 * that the same player may go on to whatever comes.
 */
function prime(): void {
  const el = element();
  try {
    el.src = silentUrl();
    void el.play().catch(() => {
      // Replaced by the real sound before it finished, or refused: the real sound says so if it is refused too.
    });
  } catch {
    // No sound on this device at all. The first real piece will say so.
  }
}

function end(s: Session): void {
  s.alive = false;
  s.abort.abort();
  for (const url of s.urls) URL.revokeObjectURL(url);
  s.urls = [];
}

function quiet(): void {
  if (session) end(session);
  session = null;
  if (audio) {
    audio.pause();
    audio.removeAttribute("src");
  }
}

function begin(): Session {
  quiet();
  const s: Session = { alive: true, abort: new AbortController(), urls: [] };
  session = s;
  prime();
  return s;
}

/** Plays one piece to its end. Ends at once, without complaint, when the reading is stopped. */
function play(s: Session, sound: Blob, speed: number): Promise<void> {
  const el = element();
  const url = URL.createObjectURL(sound);
  s.urls.push(url);
  return new Promise<void>((done, failed) => {
    const clean = (): void => {
      el.removeEventListener("ended", onEnd);
      el.removeEventListener("error", onError);
      s.abort.signal.removeEventListener("abort", onEnd);
    };
    const onEnd = (): void => {
      clean();
      done();
    };
    const onError = (): void => {
      clean();
      if (s.alive) failed(new Error("This browser could not play the sound the voice service sent."));
      else done();
    };
    el.addEventListener("ended", onEnd);
    el.addEventListener("error", onError);
    s.abort.signal.addEventListener("abort", onEnd);
    el.src = url;
    el.defaultPlaybackRate = speed;
    el.playbackRate = speed;
    el.play().catch((err: unknown) => {
      clean();
      if (!s.alive) done();
      else if (err instanceof DOMException && err.name === "NotAllowedError") failed(new Error("This browser would not play sound yet. Press Listen once more."));
      else failed(new Error("This browser could not play the sound the voice service sent."));
    });
  });
}

function fail(s: Session, err: unknown): void {
  if (!s.alive) return;
  quiet();
  set({ ...IDLE, error: messageOf(err) });
}

function finish(s: Session): void {
  if (!s.alive) return;
  quiet();
  set(IDLE);
}

export interface StoryTarget {
  worldId: string;
  storyId: number;
  messageId: number;
  /** The paragraphs to read, in order, by their place in the reply. */
  blocks: readonly number[];
  speed: number;
}

interface Cursor {
  at: number;
  part: number;
}

async function fetchAt(s: Session, target: StoryTarget, cursor: Cursor): Promise<{ heard: Heard; block: number; next: Cursor } | null> {
  const block = target.blocks[cursor.at];
  if (block === undefined) return null;
  const heard = await voiceApi.speak(target.worldId, target.storyId, target.messageId, block, cursor.part, s.abort.signal);
  return { heard, block, next: heard.more ? { at: cursor.at, part: cursor.part + 1 } : { at: cursor.at + 1, part: 0 } };
}

async function readStory(s: Session, target: StoryTarget): Promise<void> {
  let pending = fetchAt(s, target, { at: 0, part: 0 });
  for (;;) {
    const got = await pending;
    if (!s.alive) return;
    if (!got) break;
    // The next piece is asked for now, and listened to when this one is over.
    pending = fetchAt(s, target, got.next);
    pending.catch(() => {});
    if (got.heard.sound) {
      set({ ...now, block: got.block });
      await play(s, got.heard.sound, target.speed);
      if (!s.alive) return;
    }
  }
  finish(s);
}

export const reader = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  now: (): Reading => now,

  /** Reads a reply aloud from one paragraph on. Call it from a press, so the browser allows the sound. */
  listen(target: StoryTarget): void {
    if (target.blocks.length === 0) return;
    const s = begin();
    set({ what: "story", messageId: target.messageId, block: target.blocks[0]!, sample: null, error: null });
    readStory(s, target).catch((err: unknown) => fail(s, err));
  },

  /** Has one voice say the sentence that is the same for every voice. Call it from a press. */
  hear(pick: VoicePick, speed: number): void {
    const s = begin();
    set({ what: "sample", messageId: null, block: null, sample: sampleKey(pick), error: null });
    voiceApi
      .sample(pick, s.abort.signal)
      .then(async (heard) => {
        if (!s.alive) return;
        if (heard.sound) await play(s, heard.sound, speed);
        finish(s);
      })
      .catch((err: unknown) => fail(s, err));
  },

  /** Stops whatever is being read, at once. */
  stop(): void {
    quiet();
    if (now.what !== null) set({ ...IDLE, error: now.error });
  },

  /** Takes away the sentence about why the last reading ended. */
  dismiss(): void {
    if (now.error !== null) set({ ...now, error: null });
  },
};

export function sampleKey(pick: Pick<VoicePick, "service" | "voice">): string {
  return `${pick.service}:${pick.voice}`;
}
