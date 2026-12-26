// A recording made ready to be passed on: one channel, 24,000 samples a
// second, 16 bits each, as a plain sound file. That is the form Google asks
// for when a voice is made from a recording. Nothing here keeps a recording:
// it lives in the page's memory until the form it belongs to is closed.

/** Samples a second in a recording as it is passed on. */
export const CLIP_RATE = 24_000;

/** The longest sound a file may hold before it is even opened up, in seconds. */
const OPEN_MOST_SECONDS = 120;

/** A recording ready to be passed on, and how long it lasts. */
export interface Clip {
  bytes: Uint8Array;
  seconds: number;
}

/** Samples between -1 and 1 as a plain sound file of 16 bits a sample, one channel. */
export function wavOf(samples: Float32Array, rate: number): Uint8Array {
  const out = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(out.buffer);
  const text = (at: number, s: string): void => {
    for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i);
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    // Anything louder than full is held at full, so it never wraps round into noise.
    const s = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(44 + i * 2, Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), true);
  }
  return out;
}

/** Bytes as text that stands for them, the way they travel inside a request. */
export function textOfBytes(bytes: Uint8Array): string {
  let binary = "";
  // A piece at a time: a whole recording at once is more than a browser takes as arguments.
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Text that stands for bytes, back as sound a page can play. */
export function soundOfText(data: string, kind: string): Blob {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: kind });
}

/**
 * Any sound this browser can open, made ready to be passed on. Throws a
 * sentence a person can read when it cannot be opened.
 */
export async function clipOf(sound: Blob): Promise<Clip> {
  const Context = window.AudioContext;
  if (!Context || typeof OfflineAudioContext === "undefined") throw new Error("This browser cannot make a recording ready. Try another browser on the PC.");
  const opener = new Context();
  let opened: AudioBuffer;
  try {
    opened = await opener.decodeAudioData(await sound.arrayBuffer());
  } catch {
    throw new Error("That could not be opened as sound. Choose a WAV or MP3 file, or record it here.");
  } finally {
    void opener.close().catch(() => undefined);
  }
  if (!(opened.duration > 0)) throw new Error("There is no sound in that.");
  if (opened.duration > OPEN_MOST_SECONDS) throw new Error("That is far longer than a voice is made from. Half a minute is the most.");
  const frames = Math.max(1, Math.ceil(opened.duration * CLIP_RATE));
  const mixer = new OfflineAudioContext(1, frames, CLIP_RATE);
  const source = mixer.createBufferSource();
  source.buffer = opened;
  source.connect(mixer.destination);
  source.start();
  const mixed = await mixer.startRendering();
  return { bytes: wavOf(mixed.getChannelData(0), CLIP_RATE), seconds: opened.duration };
}

/** A recording being made from the microphone. */
export interface Recording {
  /** Ends it and answers with what was recorded. */
  stop(): Promise<Blob>;
  /** Ends it and throws what was recorded away. */
  cancel(): void;
}

/** Starts recording from the microphone. Throws a sentence a person can read when that cannot be done. */
export async function startRecording(): Promise<Recording> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    throw new Error("This browser will not record here. Choose a sound file instead.");
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    throw new Error("The browser was not let use a microphone. Allow it and try again, or choose a sound file instead.");
  }
  const pieces: Blob[] = [];
  const recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) pieces.push(e.data);
  };
  const release = (): void => {
    for (const track of stream.getTracks()) track.stop();
  };
  recorder.start();
  return {
    stop: () =>
      new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          release();
          resolve(new Blob(pieces, { type: recorder.mimeType || "audio/webm" }));
        };
        if (recorder.state === "inactive") recorder.onstop(new Event("stop"));
        else recorder.stop();
      }),
    cancel: () => {
      recorder.onstop = null;
      if (recorder.state !== "inactive") recorder.stop();
      release();
    },
  };
}
