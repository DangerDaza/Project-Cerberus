// Cerberus's own voice.
//
// A small model that turns text into speech, run by Cerberus itself on this
// PC by the same program that runs the model for search by meaning. There is
// no service behind it and no key: nothing that is read leaves the PC, and
// reading costs nothing. It has no window of its own and no other program to
// keep running.
//
// The model's files are large and are not part of Cerberus. They are fetched
// once, from where its makers publish them, when someone presses the button
// for it at the PC, and never by themselves. Until then this file asks the
// internet nothing at all.
//
// The model reads English only, and its makers let it be used under a licence
// that forbids some uses. The screen says both before anything is fetched.

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { BUILTIN_VOICES, type BuiltinVoiceStatus } from "../../shared/voice.ts";
import { shutUnlessDownloading, whileDownloading } from "../engine-internet.ts";
import { UserError } from "../errors.ts";
import { runtimeFix, runtimeRefused } from "../memory/embedder.ts";
import { pcmToWav, type Spoken } from "./speak.ts";

export interface BuiltinVoiceModel {
  /** Its name on Hugging Face, which is where its files come from. */
  id: string;
  /** What the screen calls it. */
  label: string;
  /** The exact version of its files, so that a later change to them cannot quietly change how it sounds. */
  revision: string;
  /** The size of what is fetched, in megabytes. */
  megabytes: number;
  /** Every file the model itself is made of. */
  files: readonly string[];
  /** Its voices. Each is one small file more, `voices/NAME.bin`. */
  voices: readonly string[];
  licence: string;
  /** Where the licence can be read in full. */
  licenceUrl: string;
}

/**
 * Supertonic, by Supertone: 66 million parameters, English, ten voices. It
 * was chosen on 25 December 2026 because the program Cerberus already carries
 * runs it as it is, with nothing else to install, and because it needs no
 * second program to turn words into sounds. (Kokoro, the other small model
 * that program knows, needs eSpeak NG for that, whose licence does not go
 * with Cerberus's.) The version is the newest of its files on that day.
 */
export const BUILTIN_VOICE_MODEL: BuiltinVoiceModel = {
  id: "onnx-community/Supertonic-TTS-ONNX",
  label: "Supertonic",
  revision: "cff123c84b0655d9d647641f1b532c3cbb8f7faa",
  megabytes: 263,
  files: [
    "config.json",
    "tokenizer.json",
    "tokenizer_config.json",
    "onnx/text_encoder.onnx",
    "onnx/text_encoder.onnx_data",
    "onnx/latent_denoiser.onnx",
    "onnx/latent_denoiser.onnx_data",
    "onnx/voice_decoder.onnx",
    "onnx/voice_decoder.onnx_data",
  ],
  voices: BUILTIN_VOICES.map((v) => v.id),
  licence: "OpenRAIL-M",
  licenceUrl: "https://huggingface.co/Supertone/supertonic/blob/main/LICENSE",
};

/** Where the model's files are published. */
const PUBLISHED_AT = "https://huggingface.co";

/** The package that runs models. It is loaded only when the voice is first used. */
const RUNTIME = "@huggingface/transformers";

/** How many steps the model takes over each piece. Its makers' own setting: fewer is faster and sounds worse. */
const STEPS = 5;
/** The pace its makers set as the usual one. How fast it is played is the screen's business. */
const PACE = 1.05;
/** A breath of silence after each piece, in seconds, so that one does not run into the next. */
const TAIL_SECONDS = 0.2;
/** The most sound one piece may come to, in seconds. A piece is a few sentences; more than this is something gone wrong. */
const MAX_SECONDS = 240;
/** One voice's file is a few thousand numbers. Anything far from that is not one. */
const VOICE_BYTES_MAX = 4 * 1024 * 1024;

const NOT_HERE = "Cerberus's own voice is not on this PC yet. Download it in Settings, under Voices, at the PC Cerberus runs on.";
const NOT_INSTALLED =
  'The part of Cerberus that runs its own voice is not installed. Run "npm install" in the Cerberus folder, or use another voice service.';

// Only the few parts of that package that are used here, so the rest of the
// app compiles whether or not it is installed.
export interface VoiceLoadOptions {
  revision: string;
  dtype: string;
  local_files_only: boolean;
  cache_dir: string;
  progress_callback?: (info: { status: string; file?: string; loaded?: number; total?: number }) => void;
}
export type VoiceSynth = ((
  text: string,
  options: { speaker_embeddings: Float32Array; num_inference_steps: number; speed: number },
) => Promise<{ audio: ArrayLike<number>; sampling_rate: number }>) & { dispose?: () => Promise<unknown> };
export interface VoiceRuntime {
  env: { allowRemoteModels: boolean; allowLocalModels: boolean; localModelPath: string; cacheDir: string | null };
  pipeline(task: "text-to-speech", model: string, options: VoiceLoadOptions): Promise<VoiceSynth>;
}

let runtime: Promise<VoiceRuntime | null> | null = null;

/**
 * The package that runs models, or null if this install came without it.
 * Where it is here and this PC would not load it, it fails with words that
 * say what the PC most likely lacks.
 */
function loadRuntime(): Promise<VoiceRuntime | null> {
  // A name the bundler and the type checker cannot follow, on purpose: the package is optional.
  const name = RUNTIME;
  runtime ??= import(name).then(
    (lib: unknown) => lib as VoiceRuntime,
    (err: unknown) => {
      const refused = wontLoad(err);
      if (refused) throw refused;
      return null;
    },
  );
  return runtime;
}

/**
 * What to say when the package that runs models is here but this PC would
 * not load it, or null when that is not what happened. Search by meaning is
 * run by the same package and says the same of itself (memory/embedder.ts);
 * "npm install" would not help such a PC.
 */
export function wontLoad(err: unknown, on: { platform: string; arch: string } = process): UserError | null {
  if (!runtimeRefused(err)) return null;
  const message = (err as Error).message.trim().slice(0, 300);
  return new UserError(`This PC would not start the part of Cerberus that runs its own voice.${runtimeFix(on)} You can also use another voice service. (${message})`, 424);
}

/** Whether the program that runs models came with this install. Only looks for its folder. */
function runtimeInstalled(): boolean {
  const places = createRequire(import.meta.url).resolve.paths(RUNTIME) ?? [];
  return places.some((dir) => existsSync(join(dir, RUNTIME, "package.json")));
}

export interface BuiltinVoiceOptions {
  /**
   * The folder Cerberus keeps models in. The voice's files go in a folder of
   * their own inside it. Null where there is no such folder (most tests): the
   * voice is then no part of that Cerberus, and nothing is looked for, fetched
   * or removed anywhere.
   */
  modelsDir: string | null;
  model?: BuiltinVoiceModel;
  /** In place of the package that runs models. For tests, and for trying the screens without the real model. */
  runtime?: () => Promise<VoiceRuntime | null>;
  /** In place of looking for that package's folder. */
  installed?: () => boolean;
  /** In place of the internet, for the voices' own small files. */
  fetch?: typeof fetch;
}

/**
 * The text as the model is handed it. The model's own reader drops every
 * letter it was not taught, so the curly marks a story is written with are
 * made into the plain ones it knows, marks that are not said are made into
 * room between words, and a line that just stops is given a full stop to end
 * on. Its makers' own page for trying the model tidies text in the same ways.
 */
export function forOwnVoice(text: string): string {
  const plain = text
    .replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"')
    .replace(/[\u2018\u2019\u201A\u00B4`]/g, "'")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/@/g, " at ")
    .replace(/[_|/\\#*~^<>{}[\]]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([,.!?;:])/g, "$1")
    .trim();
  if (!plain) return "";
  return /[.!?;:,'")]$/.test(plain) ? plain : `${plain}.`;
}

/** Whether there is anything in it the model can say: it knows the plain Latin letters and the digits, and nothing else. */
function sayable(text: string): boolean {
  return /[A-Za-z0-9]/.test(text.normalize("NFKD"));
}

/** Sound as the model gives it (numbers between -1 and 1) made into a file a browser plays, with a breath of silence after it. */
export function soundFile(audio: ArrayLike<number>, rate: number, tailSeconds = TAIL_SECONDS): Uint8Array {
  const tail = Math.max(0, Math.round(rate * tailSeconds));
  const pcm = new Uint8Array((audio.length + tail) * 2);
  const view = new DataView(pcm.buffer);
  for (let i = 0; i < audio.length; i++) {
    const v = Number(audio[i]);
    const kept = Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
    view.setInt16(i * 2, Math.round(kept * 32767), true);
  }
  return pcmToWav(pcm, rate);
}

/**
 * For tests only: a module that stands in for the program that runs models
 * (`env`, `pipeline`) and for the place the voices' files come from (`fetch`),
 * so that no test fetches anything from anywhere. Named by the environment
 * when Cerberus is started for the browser tests; never set otherwise.
 */
export async function engineFrom(path: string | undefined): Promise<Pick<BuiltinVoiceOptions, "runtime" | "fetch">> {
  if (!path) return {};
  const made = (await import(pathToFileURL(path).href)) as VoiceRuntime & { fetch?: typeof fetch };
  return { runtime: async () => made, ...(made.fetch ? { fetch: made.fetch } : {}) };
}

export class BuiltinVoice {
  readonly model: BuiltinVoiceModel;
  private readonly dir: string | null;
  private readonly getRuntime: () => Promise<VoiceRuntime | null>;
  private readonly isInstalled: () => boolean;
  private readonly fetchFile: typeof fetch;
  private loaded: Promise<VoiceSynth> | null = null;
  /** Whether the model has been started and is waiting in memory. */
  private warm = false;
  private fetchJob: Promise<void> | null = null;
  private progress: { loaded: number; total: number } | null = null;
  private lastError = "";
  private readonly voiceData = new Map<string, Float32Array>();
  // One piece of work at a time: the PC has other things to do, and two readings at once would only both be slow.
  private queue: Promise<unknown> = Promise.resolve();

  constructor(opts: BuiltinVoiceOptions) {
    this.model = opts.model ?? BUILTIN_VOICE_MODEL;
    this.dir = opts.modelsDir;
    this.getRuntime = opts.runtime ?? loadRuntime;
    const installed = opts.installed ?? (opts.runtime ? () => true : runtimeInstalled);
    this.isInstalled = () => this.dir !== null && installed();
    this.fetchFile = opts.fetch ?? ((input, init) => fetch(input, init));
  }

  /**
   * The folder the model's own files lie in, or null if any of them is
   * missing. A file fetched by Cerberus lies under the version it was fetched
   * as; one put there by hand lies beside that. Each file is written whole or
   * not at all, so a fetch that was cut short leaves some of them missing.
   */
  private modelFolder(): string | null {
    if (this.dir === null) return null;
    for (const base of [join(this.dir, this.model.id, this.model.revision), join(this.dir, this.model.id)]) {
      try {
        if (this.model.files.every((f) => statSync(join(base, f)).size > 0)) return base;
      } catch {
        // Missing or not readable: treated as not there.
      }
    }
    return null;
  }

  private voiceFile(folder: string, voice: string): string {
    return join(folder, "voices", `${voice}.bin`);
  }

  /** Whether everything is on this PC: the model and every one of its voices. A cheap look at the folder. */
  downloaded(): boolean {
    const folder = this.modelFolder();
    if (!folder) return false;
    try {
      return this.model.voices.every((v) => statSync(this.voiceFile(folder, v)).size > 0);
    } catch {
      return false;
    }
  }

  status(): BuiltinVoiceStatus {
    return {
      installed: this.isInstalled(),
      downloaded: this.downloaded(),
      megabytes: this.model.megabytes,
      fetching: this.fetchJob ? (this.progress ?? { loaded: 0, total: 0 }) : null,
      error: this.lastError,
    };
  }

  private load(download: boolean): Promise<VoiceSynth> {
    return (async () => {
      const dir = this.dir;
      const lib = dir === null ? null : await this.getRuntime();
      if (!lib || dir === null) throw new UserError(NOT_INSTALLED, 409);
      // Models are looked for in Cerberus's own folder and nowhere else. The
      // internet is asked only while a fetch someone started is running.
      // The switch for the internet is shared with search by meaning, so it is
      // counted and not set: see engine-internet.ts.
      lib.env.allowLocalModels = true;
      lib.env.localModelPath = dir;
      lib.env.cacheDir = dir;
      const sizes = new Map<string, { loaded: number; total: number }>();
      const options: VoiceLoadOptions = {
        // The version matters only to a fetch: a folder holds one version.
        revision: download ? this.model.revision : "main",
        dtype: "fp32",
        local_files_only: !download,
        cache_dir: dir,
        progress_callback: download
          ? (info) => {
              if (info.status !== "progress" || !info.file) return;
              sizes.set(info.file, { loaded: info.loaded ?? 0, total: info.total ?? 0 });
              let loaded = 0;
              let total = 0;
              for (const s of sizes.values()) {
                loaded += s.loaded;
                total += s.total;
              }
              this.progress = { loaded, total };
            }
          : undefined,
      };
      // A model that is here is loaded from its folder, by the folder's path,
      // as search by meaning loads its own: asked for by name with nothing
      // allowed from the internet, the package does not find a fetched model.
      const from = download ? this.model.id : this.modelFolder();
      if (from === null) throw new UserError(NOT_HERE, 409);
      const start = (): Promise<VoiceSynth> => lib.pipeline("text-to-speech", from, options);
      try {
        if (download) return await whileDownloading(lib.env, start);
        shutUnlessDownloading(lib.env);
        return await start();
      } catch (err) {
        if (err instanceof UserError) throw err;
        const raw = (err instanceof Error ? err.message : String(err)).replace(/\s+/g, " ").slice(0, 300);
        if (!download) throw new UserError(`Cerberus's own voice is on this PC but could not be started: ${raw}`, 424);
        // What the package says when the place the files come from did not answer as expected, and it goes on saying it until Cerberus is started again.
        if (/tokenizer_class/.test(raw)) {
          throw new UserError("The voice could not be downloaded: the place its files come from did not answer. Close Cerberus, start it again, and try once more.", 424);
        }
        throw new UserError(`The voice could not be downloaded: ${raw}`, 424);
      }
    })();
  }

  private ready(): Promise<VoiceSynth> {
    if (!this.loaded) {
      const attempt = this.load(false);
      this.loaded = attempt;
      // A failed start is tried again next time, in case the files have arrived since.
      attempt.catch(() => {
        if (this.loaded === attempt) this.loaded = null;
      });
    }
    return this.loaded;
  }

  /** Fetches the ten voices' own small files, each written whole or not at all. */
  private async fetchVoices(folder: string): Promise<void> {
    for (const voice of this.model.voices) {
      const to = this.voiceFile(folder, voice);
      try {
        if (statSync(to).size > 0) continue;
      } catch {
        // Not there yet.
      }
      const url = `${PUBLISHED_AT}/${this.model.id}/resolve/${this.model.revision}/voices/${voice}.bin`;
      let res: Response;
      try {
        res = await this.fetchFile(url);
      } catch {
        throw new UserError("The voice could not be downloaded: the place its files come from did not answer. Check that this PC is online, and try once more.", 424);
      }
      if (!res.ok) throw new UserError(`The voice could not be downloaded: the place its files come from answered with an error (${res.status}) for one of its voices.`, 424);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length === 0 || bytes.length > VOICE_BYTES_MAX || bytes.length % 4 !== 0) {
        throw new UserError("The voice could not be downloaded: what came for one of its voices is not a voice.", 424);
      }
      mkdirSync(dirname(to), { recursive: true });
      const part = `${to}.part`;
      writeFileSync(part, bytes);
      renameSync(part, to);
    }
  }

  /**
   * Fetches the model's files into Cerberus's own folder, then starts it.
   * Only ever called because someone pressed the button for it. It answers at
   * once; how far it has got, and whether it worked, is in `status()`.
   */
  fetch(done?: () => void): void {
    if (this.fetchJob || this.dir === null) return;
    if (this.downloaded()) {
      done?.();
      return;
    }
    this.lastError = "";
    this.progress = { loaded: 0, total: 0 };
    const job = (async () => {
      const attempt = this.load(true);
      const synth = await attempt;
      try {
        const folder = this.modelFolder();
        if (!folder) throw new UserError("The download finished, but the voice's files are not where Cerberus looks for them. Try once more.", 424);
        await this.fetchVoices(folder);
      } catch (err) {
        // The model started but the voice is not whole. Nothing would ever let go of it: it would sit in memory, and Windows would not delete its files.
        await synth.dispose?.().catch(() => undefined);
        throw err;
      }
      this.loaded = Promise.resolve(synth);
      this.warm = true;
      done?.();
    })();
    this.fetchJob = job.then(
      () => {
        this.fetchJob = null;
        this.progress = null;
      },
      (err: unknown) => {
        this.fetchJob = null;
        this.progress = null;
        this.lastError = err instanceof UserError ? err.message : "The voice could not be downloaded. Try once more.";
      },
    );
  }

  /** Settles when the fetch that is running, if any, is over, whichever way it went. */
  async settled(): Promise<void> {
    await this.fetchJob;
  }

  /**
   * Takes the voice's files off this PC again, and gives its memory back.
   * Only the voice's own folder inside Cerberus's models folder is touched.
   */
  async remove(): Promise<void> {
    if (this.fetchJob) throw new UserError("The voice is being downloaded right now. Wait until that is over.", 409);
    // A line that is being made is let finish, and the model is let go of
    // first: Windows will not delete a file that a running model still holds.
    await this.inTurn(() => this.forget());
    if (this.dir !== null) {
      try {
        rmSync(join(this.dir, this.model.id), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {
        throw new UserError("The voice's files are still in use, so they could not be removed. Close Cerberus, start it again, and remove the voice then.", 409);
      }
    }
    this.lastError = "";
  }

  /** Lets go of the model, so its memory is given back. Its files stay. Settles once it has been let go of. */
  async forget(): Promise<void> {
    const was = this.loaded;
    this.loaded = null;
    this.warm = false;
    this.voiceData.clear();
    try {
      await (await was)?.dispose?.();
    } catch {
      // A model that never started, or that will not be let go of, has nothing more to give back.
    }
  }

  private voice(name: string): Float32Array {
    const kept = this.voiceData.get(name);
    if (kept) return kept;
    const folder = this.modelFolder();
    if (!folder) throw new UserError(NOT_HERE, 409);
    let bytes: Buffer;
    try {
      bytes = readFileSync(this.voiceFile(folder, name));
    } catch {
      throw new UserError(NOT_HERE, 409);
    }
    if (bytes.length === 0 || bytes.length % 4 !== 0) throw new UserError("One of the voice's files on this PC is damaged. Remove the voice in Settings, under Voices, and download it again.", 424);
    // Copied out, so the numbers start where numbers must start in memory.
    const data = new Float32Array(bytes.length / 4);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    for (let i = 0; i < data.length; i++) data[i] = view.getFloat32(i * 4, true);
    this.voiceData.set(name, data);
    return data;
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => {});
    return next;
  }

  /**
   * Reads one line and says how long that took against how long the line
   * lasts when played. `warm` is false when the model had to be started
   * first, which only the first reading after Cerberus starts pays for.
   */
  async measure(voice: string, text: string): Promise<{ ms: number; soundMs: number; warm: boolean }> {
    const warm = this.warm;
    const started = Date.now();
    const spoken = await this.speak(voice, text);
    const ms = Date.now() - started;
    // A sound file as made here: a 44-byte head, then 16-bit samples at the rate the head names.
    const view = new DataView(spoken.bytes.buffer, spoken.bytes.byteOffset, spoken.bytes.byteLength);
    const rate = view.getUint32(24, true);
    const soundMs = rate > 0 ? Math.round(((spoken.bytes.length - 44) / 2 / rate) * 1000) : 0;
    return { ms, soundMs, warm };
  }

  /** Has one piece of text said in one of its voices. Answers with a sound file, or throws a sentence a person can read. */
  speak(voice: string, text: string, signal?: AbortSignal): Promise<Spoken> {
    if (!this.model.voices.includes(voice)) {
      return Promise.reject(new UserError("Cerberus's own voice has no voice of that name. Pick the voice again in Settings, under Voices.", 424));
    }
    if (!this.isInstalled()) return Promise.reject(new UserError(NOT_INSTALLED, 409));
    if (this.fetchJob) return Promise.reject(new UserError("Cerberus's own voice is still being downloaded. It can read once that is over.", 409));
    if (!this.downloaded()) return Promise.reject(new UserError(NOT_HERE, 409));
    const said = forOwnVoice(text);
    return this.inTurn(async () => {
      // Whoever asked may have stopped listening while this waited its turn.
      if (signal?.aborted) throw new UserError("That reading was stopped before it began.", 409);
      // A line in letters the model was never taught is passed over in silence, not read as noise.
      if (!sayable(said)) return { bytes: soundFile(new Float32Array(0), 44_100, 0.3), kind: "audio/wav" as const };
      const synth = await this.ready();
      this.warm = true;
      const style = this.voice(voice);
      let out: { audio: ArrayLike<number>; sampling_rate: number };
      try {
        out = await synth(said, { speaker_embeddings: style, num_inference_steps: STEPS, speed: PACE });
      } catch (err) {
        const raw = (err instanceof Error ? err.message : String(err)).replace(/\s+/g, " ").slice(0, 300);
        throw new UserError(`Cerberus's own voice could not read that line: ${raw}`, 424);
      }
      const rate = Number(out?.sampling_rate);
      const audio = out?.audio;
      if (!audio || !Number.isFinite(rate) || rate < 8000 || rate > 96_000 || audio.length === 0) {
        throw new UserError("Cerberus's own voice made no sound for that line.", 424);
      }
      if (audio.length > rate * MAX_SECONDS) throw new UserError("Cerberus's own voice made more sound than a few sentences could take. That line was not read.", 424);
      return { bytes: soundFile(audio, rate), kind: "audio/wav" as const };
    });
  }
}
