// The one thing on the page that makes sound.
//
// It reads a reply a paragraph at a time: while one paragraph plays, the next
// is fetched, so there is no wait between them and never more than one
// request out. It stops at once when told to. A piece that fails ends the
// reading with a sentence; nothing is ever asked for twice by itself.
//
// Where it is asked to, it reads on from the end of one reply into the next,
// and the first paragraph of that reply is fetched while the last of this one
// plays, so there is no wait between replies either.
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
  /**
   * True from a press until the first sound of it is heard, and again whenever
   * the next piece has not come by the time the one before is over. A voice
   * service can take seconds, and the press has to show for all of them.
   */
  waiting: boolean;
  /** Why the last reading ended early, in a sentence. It stays until dismissed or until the next reading starts. */
  error: string | null;
  /**
   * Where a reading that a press began ended early: the paragraph it had got
   * to. The sentence is then said there, beside the button that was pressed,
   * and not at the foot of the story, which may be a long way off. Null for a
   * reading that began by itself and for a voice being tried.
   */
  errorAt: { messageId: number; block: number } | null;
}

const IDLE: Reading = { what: null, messageId: null, block: null, sample: null, waiting: false, error: null, errorAt: null };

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
  /** True when a press began it. */
  pressed: boolean;
}

let session: Session | null = null;
let audio: HTMLAudioElement | null = null;
let silence: string | null = null;
/** True once this page has played something. From then on the browser lets it play without a press. */
let allowed = false;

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
    void el.play().then(
      () => {
        allowed = true;
      },
      () => {
        // Replaced by the real sound before it finished, or refused: the real sound says so if it is refused too.
      },
    );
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

/** `pressed` is false for a reading that starts by itself: there is no press to borrow, so nothing is played ahead of the sound. */
function begin(pressed = true): Session {
  quiet();
  const s: Session = { alive: true, abort: new AbortController(), urls: [], pressed };
  session = s;
  if (pressed) prime();
  return s;
}

const REFUSED = "This browser would not play sound yet. Press play once more.";
const REFUSED_BY_ITSELF = "This browser would not read the new reply by itself yet. Press play on it once, and from then on it will.";

/** Plays one piece to its end. Ends at once, without complaint, when the reading is stopped. */
function play(s: Session, sound: Blob, speed: number, refused = REFUSED): Promise<void> {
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
    el.play().then(
      () => {
        allowed = true;
      },
      (err: unknown) => {
        clean();
        if (!s.alive) done();
        else if (err instanceof DOMException && err.name === "NotAllowedError") failed(new Error(refused));
        else failed(new Error("This browser could not play the sound the voice service sent."));
      },
    );
  });
}

/** Ends a reading with a sentence. One that a press began says it where the reading had got to. */
function fail(s: Session, err: unknown): void {
  if (!s.alive) return;
  const at = s.pressed && now.what === "story" && now.messageId !== null && now.block !== null ? { messageId: now.messageId, block: now.block } : null;
  quiet();
  set({ ...IDLE, error: messageOf(err), errorAt: at });
}

function finish(s: Session): void {
  if (!s.alive) return;
  quiet();
  set(IDLE);
}

/** Some paragraphs of one reply, in the order they are read, by their place in the reply. */
export interface ReplyPart {
  messageId: number;
  blocks: readonly number[];
}

export interface StoryTarget extends ReplyPart {
  worldId: string;
  storyId: number;
  speed: number;
  /**
   * With reading on: the reply read after the one given, or null at the
   * story's newest words. Asked when a reply's last paragraph is on its way.
   */
  next?: (after: number) => ReplyPart | null;
  /** Told of each paragraph as it is first asked of the voice service. */
  asking?: (messageId: number, block: number) => void;
  /** True when no press started this reading. */
  byItself?: boolean;
}

interface Cursor {
  reply: ReplyPart;
  at: number;
  part: number;
}

/** Where reading goes after the piece at the cursor: the rest of a long paragraph, the next paragraph, the next reply, or nowhere. */
function after(target: StoryTarget, cursor: Cursor, more: boolean): Cursor | null {
  if (more) return { ...cursor, part: cursor.part + 1 };
  if (cursor.at + 1 < cursor.reply.blocks.length) return { reply: cursor.reply, at: cursor.at + 1, part: 0 };
  const reply = target.next?.(cursor.reply.messageId) ?? null;
  return reply && reply.blocks.length > 0 ? { reply, at: 0, part: 0 } : null;
}

async function fetchAt(s: Session, target: StoryTarget, cursor: Cursor | null): Promise<{ heard: Heard; at: Cursor; next: Cursor | null } | null> {
  const block = cursor?.reply.blocks[cursor.at];
  if (!cursor || block === undefined) return null;
  if (cursor.part === 0) target.asking?.(cursor.reply.messageId, block);
  const heard = await voiceApi.speak(target.worldId, target.storyId, cursor.reply.messageId, block, cursor.part, s.abort.signal);
  return { heard, at: cursor, next: after(target, cursor, heard.more) };
}

/** Said when a press was answered with no sound at all, so that it is never answered with nothing. */
const NOTHING_CAME = "Nothing came back to read aloud from here. Press play once more, or on another line.";

async function readStory(s: Session, target: StoryTarget): Promise<void> {
  let pending = fetchAt(s, target, { reply: target, at: 0, part: 0 });
  let sounded = false;
  for (;;) {
    const got = await pending;
    if (!s.alive) return;
    if (!got) break;
    // The next piece is asked for now, and listened to when this one is over.
    let here = false;
    const next = fetchAt(s, target, got.next);
    pending = next;
    next.then(
      () => (here = true),
      () => (here = true),
    );
    if (got.heard.sound) {
      sounded = true;
      set({ ...now, messageId: got.at.reply.messageId, block: got.at.reply.blocks[got.at.at]!, waiting: false });
      await play(s, got.heard.sound, target.speed, target.byItself ? REFUSED_BY_ITSELF : REFUSED);
      if (!s.alive) return;
      // This piece is over and the next has not come: the wait shows again.
      if (!here) set({ ...now, waiting: true });
    }
  }
  if (!sounded && s.pressed) throw new Error(NOTHING_CAME);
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

  /**
   * Reads a reply aloud from one paragraph on. Call it from a press, so the
   * browser allows the sound. A reading that starts by itself says so in the
   * target: it only sounds where this page has made sound before.
   */
  listen(target: StoryTarget): void {
    if (target.blocks.length === 0) return;
    const s = begin(target.byItself !== true);
    set({ what: "story", messageId: target.messageId, block: target.blocks[0]!, sample: null, waiting: true, error: null, errorAt: null });
    readStory(s, target).catch((err: unknown) => fail(s, err));
  },

  /** Has one voice say the sentence that is the same for every voice. Call it from a press. */
  hear(pick: VoicePick, speed: number): void {
    const s = begin();
    set({ what: "sample", messageId: null, block: null, sample: sampleKey(pick), waiting: true, error: null, errorAt: null });
    voiceApi
      .sample(pick, s.abort.signal)
      .then(async (heard) => {
        if (!s.alive) return;
        if (heard.sound) {
          set({ ...now, waiting: false });
          await play(s, heard.sound, speed);
        }
        finish(s);
      })
      .catch((err: unknown) => fail(s, err));
  },

  /** Stops whatever is being read, at once. */
  stop(): void {
    quiet();
    if (now.what !== null) set({ ...IDLE, error: now.error, errorAt: now.errorAt });
  },

  /**
   * Makes the page ready to play sound later without a press. Call it from a
   * press or a key: a moment of nothing is played, once, and only while
   * nothing is being read. After that it does nothing.
   */
  ready(): void {
    if (allowed || session) return;
    prime();
  },

  /** Says something in the place where a reading that ended early says why. Never over a reading that is going on. */
  tell(sentence: string): void {
    if (now.what === null) set({ ...IDLE, error: sentence });
  },

  /** Takes away the sentence about why the last reading ended. */
  dismiss(): void {
    if (now.error !== null) set({ ...now, error: null, errorAt: null });
  },

  /**
   * The line a reading ended at is not on the screen, so the sentence about
   * it is said at the foot of the story instead, where it always was.
   */
  sayAtFoot(): void {
    if (now.error !== null && now.errorAt !== null) set({ ...now, errorAt: null });
  },
};

export function sampleKey(pick: Pick<VoicePick, "service" | "voice">): string {
  return `${pick.service}:${pick.voice}`;
}
