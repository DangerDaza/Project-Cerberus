// The engines that turn a text into a fingerprint of its meaning.
//
// There are two, and Settings chooses:
//
//   built in     A small model that runs inside Cerberus itself, on this PC.
//                No window of its own, no other program to keep running, and
//                nothing leaves the PC. The model's files are fetched once,
//                when you press the button for it and never by themselves.
//   connection   Any service that answers on the OpenAI-style "embeddings"
//                address: Ollama, LM Studio, llama.cpp, or a cloud service.
//                Then the texts go wherever that connection points.
//
// A third, the stand-in, is for tests: it needs no model and always gives the
// same answer.
//
// Fingerprints made by different engines or models cannot be compared with
// each other, so every engine has an `id` that says exactly what made them,
// and a fingerprint is only ever compared with others of the same id.
//
// A question and a note are not fingerprinted alike: models built for search
// expect a question to be marked as one, each in its own way. That is what
// the two methods are for.

import { existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { normalizeOpenAiBaseUrl } from "../ai/openai.ts";
import { shutUnlessDownloading, whileDownloading } from "../engine-internet.ts";
import { unit } from "./meaning.ts";
import { words } from "./words.ts";

export interface Embedder {
  /** Says what made the fingerprints: engine, model and how. Two different ids are never compared. */
  readonly id: string;
  /** Fingerprints of notes, in the order given. */
  notes(texts: readonly string[], signal?: AbortSignal): Promise<Float32Array[]>;
  /** The fingerprint of what was just said, to hold against the notes. */
  question(text: string, signal?: AbortSignal): Promise<Float32Array>;
}

/** Something went wrong that the player can do something about. The message is written for the screen. */
export class MeaningError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MeaningError";
  }
}

// ---- the built-in engine -----------------------------------------------------------

export interface BuiltinModel {
  /** Its name on Hugging Face, which is where its files come from. */
  id: string;
  /** What the screen calls it. */
  label: string;
  /** The exact version of its files, so that a later change to them cannot quietly change what is found. */
  revision: string;
  /** Which of its files is used. "fp32" is the model as it was trained. */
  dtype: "fp32" | "q8";
  /** The size of what is fetched, in megabytes. */
  megabytes: number;
  /** Every file the model is made of. All of them must be there before it counts as downloaded. */
  files: readonly string[];
  /** What the model expects in front of a question, in its makers' words. */
  questionPrefix: string;
  licence: string;
  /** One line for the screen. */
  about: string;
}

/**
 * The models the built-in engine knows how to use. The first is the one a new
 * install is offered. Each is English only.
 *
 * Which goes first was decided by measuring both on the four saved runs of
 * the long memory test (decision M3): they came out close, and all-MiniLM-L6-v2
 * a little ahead on the harder questions (344 of 400 against 337).
 *
 * all-MiniLM-L6-v2: the small model most tools have used since 2021. One
 * file, and nothing to put in front of a question.
 *
 * mdbr-leaf-ir: 23 million parameters, made for search, Apache 2.0. Its makers
 * report the best score of any model up to 100 million parameters on the BEIR
 * search benchmark (53.55 against 41.95 for all-MiniLM-L6-v2). Its card gives
 * the question prefix below and reads the fingerprint from the output named
 * `sentence_embedding`. Its numbers lie in a second file beside the first.
 */
export const BUILTIN_MODELS: readonly BuiltinModel[] = [
  {
    id: "Xenova/all-MiniLM-L6-v2",
    label: "MiniLM",
    revision: "751bff37182d3f1213fa05d7196b954e230abad9",
    dtype: "fp32",
    megabytes: 91,
    files: ["config.json", "tokenizer.json", "tokenizer_config.json", "onnx/model.onnx"],
    questionPrefix: "",
    licence: "Apache 2.0",
    about: "The small model most tools have used since 2021. It found the most in Cerberus's own test, so it is offered first. English only.",
  },
  {
    id: "MongoDB/mdbr-leaf-ir",
    label: "LEAF",
    revision: "4262131b32c3182bd06e67e92ae69d7bd66e0c5c",
    dtype: "fp32",
    megabytes: 92,
    files: ["config.json", "tokenizer.json", "tokenizer_config.json", "onnx/model.onnx", "onnx/model.onnx_data"],
    questionPrefix: "Represent this sentence for searching relevant passages: ",
    licence: "Apache 2.0",
    about: "Newer, and made for finding the note that answers a question. In Cerberus's own test it came out close behind MiniLM. English only.",
  },
];

export function builtinModel(id: string): BuiltinModel {
  return BUILTIN_MODELS.find((m) => m.id === id) ?? BUILTIN_MODELS[0]!;
}

/** The package that runs models. It is loaded only when the built-in engine is first used. */
const RUNTIME = "@huggingface/transformers";

// Only the few parts of that package that are used here, so the rest of the
// app compiles whether or not it is installed.
interface Tensor {
  dims: number[];
  data: ArrayLike<number> | ArrayLike<bigint>;
}
interface LoadOptions {
  revision: string;
  dtype?: string;
  local_files_only: boolean;
  cache_dir: string;
  progress_callback?: (info: { status: string; file?: string; loaded?: number; total?: number }) => void;
}
export interface MeaningRuntime {
  env: { allowRemoteModels: boolean; allowLocalModels: boolean; localModelPath: string; cacheDir: string | null };
  AutoTokenizer: { from_pretrained(id: string, options: LoadOptions): Promise<(texts: string[], options: { padding: boolean; truncation: boolean }) => Record<string, Tensor>> };
  AutoModel: {
    from_pretrained(id: string, options: LoadOptions): Promise<((inputs: Record<string, Tensor>) => Promise<Record<string, Tensor | undefined>>) & { dispose?: () => Promise<unknown> }>;
  };
}

let runtime: Promise<MeaningRuntime> | null = null;

/** The package that runs models. Fails with words for the player when it cannot be used here. */
function loadRuntime(): Promise<MeaningRuntime> {
  // A name the bundler and the type checker cannot follow, on purpose: the package is optional.
  const name = RUNTIME;
  runtime ??= import(name).then(
    (lib: unknown) => lib as MeaningRuntime,
    (err: unknown) => {
      throw noRuntime(err);
    },
  );
  return runtime;
}

/**
 * Whether the package that runs models is there but this PC would not load
 * the program inside it. That is what a PC without Microsoft's Visual C++
 * Redistributable does, and fetching the packages again does not help it.
 */
export function runtimeRefused(err: unknown): boolean {
  return err instanceof Error && (err as Error & { code?: string }).code === "ERR_DLOPEN_FAILED";
}

/** What such a PC most likely needs, as a sentence to add. Nothing where no remedy is known. */
export function runtimeFix(on: { platform: string; arch: string } = process): string {
  return on.platform === "win32"
    ? ` It most likely needs the Microsoft Visual C++ Redistributable: get it from https://aka.ms/vc14/vc_redist.${on.arch === "arm64" ? "arm64" : "x64"}.exe, open it, then close Cerberus and start it again.`
    : "";
}

/**
 * Why the package that runs models could not be loaded. It is either not
 * there, or it is there and Windows would not load the program inside it.
 * Cerberus's own voice is run by the same package and tells the two apart in
 * the same way (voice/builtin.ts).
 */
export function noRuntime(err: unknown, on: { platform: string; arch: string } = process): MeaningError {
  if (!runtimeRefused(err)) {
    return new MeaningError(
      "The part of Cerberus that runs the built-in model is not installed. Run \"npm install\" in the Cerberus folder, or choose a connection for search by meaning instead.",
    );
  }
  const message = (err as Error).message;
  return new MeaningError(
    `This PC would not start the part of Cerberus that runs the built-in model.${runtimeFix(on)} You can also choose a connection for search by meaning instead. (${message.trim().slice(0, 300)})`,
  );
}

/**
 * Whether the program that runs models came with this install. Only looks
 * for its folder: the program itself is large, and is not loaded until
 * search by meaning is used.
 */
export function builtinInstalled(): boolean {
  const places = createRequire(import.meta.url).resolve.paths(RUNTIME) ?? [];
  return places.some((dir) => existsSync(join(dir, RUNTIME, "package.json")));
}

/** How far a download has got. */
export interface DownloadProgress {
  /** Bytes fetched so far, over every file. */
  loaded: number;
  /** Bytes in all, as far as is known yet. */
  total: number;
}

/** How many notes are fingerprinted in one go. */
const BATCH = 16;

export class BuiltinEmbedder implements Embedder {
  readonly model: BuiltinModel;
  private readonly dir: string;
  private loaded: Promise<{ tokenize: (texts: string[]) => Record<string, Tensor>; run: (inputs: Record<string, Tensor>) => Promise<Record<string, Tensor | undefined>> }> | null = null;
  // One piece of work at a time: the model is small and the PC has other things to do.
  private queue: Promise<unknown> = Promise.resolve();

  private readonly getRuntime: () => Promise<MeaningRuntime>;

  /** `runtime` stands in for the package that runs models. For tests. */
  constructor(opts: { model: BuiltinModel; modelsDir: string; runtime?: () => Promise<MeaningRuntime> }) {
    this.model = opts.model;
    this.dir = opts.modelsDir;
    this.getRuntime = opts.runtime ?? loadRuntime;
  }

  get id(): string {
    return `builtin:${this.model.id}@${this.model.revision.slice(0, 8)}:${this.model.dtype}`;
  }

  /**
   * The folder this model's files lie in, or null if any of them is missing.
   * A file fetched by Cerberus lies under the version it was fetched as; one
   * put there by hand lies beside that. Each file is written whole or not at
   * all, so a download that was cut short leaves some of them missing.
   */
  folder(): string | null {
    for (const base of [join(this.dir, this.model.id, this.model.revision), join(this.dir, this.model.id)]) {
      try {
        if (this.model.files.every((f) => statSync(join(base, f)).size > 0)) return base;
      } catch {
        // Missing or not readable: treated as not there.
      }
    }
    return null;
  }

  /** Whether the model's files are on this PC already. A cheap look at the folder; the real proof is loading it. */
  downloaded(): boolean {
    return this.folder() !== null;
  }

  private load(download: ((p: DownloadProgress) => void) | null): NonNullable<BuiltinEmbedder["loaded"]> {
    return (async () => {
      const lib = await this.getRuntime();
      // Models are looked for in Cerberus's own folder and nowhere else. The
      // internet is asked only while a download you started is running.
      // The switch for the internet is shared with Cerberus's own voice, so it
      // is counted and not set: see engine-internet.ts.
      lib.env.allowLocalModels = true;
      lib.env.localModelPath = this.dir;
      lib.env.cacheDir = this.dir;
      const sizes = new Map<string, { loaded: number; total: number }>();
      const options: LoadOptions = {
        // The version matters only to a download: a folder holds one version.
        revision: download === null ? "main" : this.model.revision,
        local_files_only: download === null,
        cache_dir: this.dir,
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
              download({ loaded, total });
            }
          : undefined,
      };
      // A model that is here is loaded from its folder, by the folder's path.
      // Asked for by name with nothing allowed from the internet, the package
      // looks for a fetched model's files beside its version's folder and not
      // in it, does not find them, and remembers that for as long as it runs.
      const from = download === null ? this.folder() : this.model.id;
      if (from === null) {
        throw new MeaningError(`The built-in model "${this.model.label}" is not on this PC yet. Download it in Settings, under Search by meaning.`);
      }
      const start = async (): Promise<Awaited<NonNullable<BuiltinEmbedder["loaded"]>>> => {
        const tokenizer = await lib.AutoTokenizer.from_pretrained(from, options);
        const model = await lib.AutoModel.from_pretrained(from, { ...options, dtype: this.model.dtype });
        if (download !== null && this.folder() === null) {
          throw new MeaningError(`The download finished, but the model's files are not where Cerberus looks for them, under ${this.dir}.`);
        }
        return {
          tokenize: (texts: string[]) => tokenizer(texts, { padding: true, truncation: true }),
          run: (inputs: Record<string, Tensor>) => model(inputs),
        };
      };
      try {
        if (download !== null) return await whileDownloading(lib.env, start);
        shutUnlessDownloading(lib.env);
        return await start();
      } catch (err) {
        if (err instanceof MeaningError) throw err;
        const raw = err instanceof Error ? err.message : String(err);
        if (download === null) {
          throw new MeaningError(`The built-in model "${this.model.label}" is on this PC but could not be started: ${raw.slice(0, 300)}`);
        }
        // What the package says when the place the files come from did not answer as expected, and it goes on saying it until Cerberus is started again.
        if (/tokenizer_class/.test(raw)) {
          throw new MeaningError("The model could not be downloaded: the place its files come from did not answer. Close Cerberus, start it again, and try once more.");
        }
        throw new MeaningError(`The model could not be downloaded: ${raw.slice(0, 300)}`);
      }
    })();
  }

  private ready(): NonNullable<BuiltinEmbedder["loaded"]> {
    if (!this.loaded) {
      const attempt = this.load(null);
      this.loaded = attempt;
      // A failed load is tried again next time, in case the files have arrived since.
      attempt.catch(() => {
        if (this.loaded === attempt) this.loaded = null;
      });
    }
    return this.loaded;
  }

  /** Fetch the model's files into Cerberus's own folder, then load it. Only ever called because the player asked. */
  async download(onProgress: (p: DownloadProgress) => void): Promise<void> {
    const attempt = this.load(onProgress);
    this.loaded = attempt;
    try {
      await attempt;
    } catch (err) {
      if (this.loaded === attempt) this.loaded = null;
      throw err;
    }
  }

  /** Let go of the model, so its memory is given back. */
  forget(): void {
    this.loaded = null;
  }

  private async embed(texts: string[]): Promise<Float32Array[]> {
    const m = await this.ready();
    const out: Float32Array[] = [];
    for (let at = 0; at < texts.length; at += BATCH) {
      const batch = texts.slice(at, at + BATCH);
      const inputs = m.tokenize(batch);
      const result = await m.run(inputs);
      out.push(...fingerprints(result, inputs, batch.length));
    }
    return out;
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => {});
    return next;
  }

  notes(texts: readonly string[]): Promise<Float32Array[]> {
    if (texts.length === 0) return Promise.resolve([]);
    return this.inTurn(() => this.embed([...texts]));
  }

  async question(text: string): Promise<Float32Array> {
    const [v] = await this.inTurn(() => this.embed([this.model.questionPrefix + text]));
    return v!;
  }
}

/**
 * Reads the fingerprints out of what a model returned. A model made for
 * search hands them over ready, under `sentence_embedding`. An older one
 * returns a row of numbers for every piece of every text, and the fingerprint
 * is their average, counting only the pieces that are real text and not
 * padding.
 */
export function fingerprints(result: Record<string, Tensor | undefined>, inputs: Record<string, Tensor>, count: number): Float32Array[] {
  const ready = result.sentence_embedding;
  if (ready && ready.dims.length === 2 && ready.dims[0] === count) {
    const width = ready.dims[1]!;
    const data = ready.data as ArrayLike<number>;
    return Array.from({ length: count }, (_, i) => {
      const row = new Float32Array(width);
      for (let k = 0; k < width; k++) row[k] = data[i * width + k]!;
      return unit(row);
    });
  }
  const hidden = result.last_hidden_state ?? result.token_embeddings;
  const mask = inputs.attention_mask;
  if (!hidden || hidden.dims.length !== 3 || hidden.dims[0] !== count || !mask) {
    throw new MeaningError("The model answered in a form Cerberus does not know how to read.");
  }
  const [, length, width] = hidden.dims as [number, number, number];
  const data = hidden.data as ArrayLike<number>;
  const out: Float32Array[] = [];
  for (let i = 0; i < count; i++) {
    const sum = new Float64Array(width);
    let real = 0;
    for (let t = 0; t < length; t++) {
      if (Number(mask.data[i * length + t]) === 0) continue;
      real++;
      const from = (i * length + t) * width;
      for (let k = 0; k < width; k++) sum[k]! += data[from + k]!;
    }
    if (real > 0) for (let k = 0; k < width; k++) sum[k]! /= real;
    out.push(unit(sum));
  }
  return out;
}

// ---- through a connection ----------------------------------------------------------

/**
 * What some well-known models expect in front of a question and in front of
 * a note. Matched by a piece of the model's name, since every service names
 * them a little differently. A model that is not here gets nothing in front,
 * which is right for most. Each line was checked against its makers' own
 * page on 25 December 2026.
 */
const KNOWN_PREFIXES: readonly { match: RegExp; question: string; note: string }[] = [
  { match: /nomic-embed-text/i, question: "search_query: ", note: "search_document: " },
  { match: /embeddinggemma/i, question: "task: search result | query: ", note: "title: none | text: " },
  { match: /mxbai-embed-large|snowflake-arctic-embed(?!2)|bge-(small|base|large)-en|mdbr-leaf/i, question: "Represent this sentence for searching relevant passages: ", note: "" },
  { match: /(^|[^a-z])e5-/i, question: "query: ", note: "passage: " },
];

export function prefixesFor(model: string): { question: string; note: string } {
  const known = KNOWN_PREFIXES.find((k) => k.match.test(model));
  return known ? { question: known.question, note: known.note } : { question: "", note: "" };
}

export class ConnectionEmbedder implements Embedder {
  private readonly name: string;
  private readonly base: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly prefix: { question: string; note: string };

  constructor(opts: { name: string; baseUrl: string; apiKey: string; model: string }) {
    this.name = opts.name;
    this.base = normalizeOpenAiBaseUrl(opts.baseUrl);
    this.apiKey = opts.apiKey;
    this.model = opts.model.trim();
    this.prefix = prefixesFor(this.model);
  }

  get id(): string {
    return `connection:${this.base}:${this.model}`;
  }

  private async ask(texts: string[], signal?: AbortSignal): Promise<Float32Array[]> {
    if (!this.base) throw new MeaningError(`The connection "${this.name}" has no address.`);
    if (!this.model) throw new MeaningError("Search by meaning needs the name of an embedding model, as the service lists it.");
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;
    let res: Response;
    try {
      res = await fetch(`${this.base}/embeddings`, {
        method: "POST",
        headers,
        body: JSON.stringify({ model: this.model, input: texts }),
        signal: signal ?? AbortSignal.timeout(60_000),
      });
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      throw new MeaningError(`"${this.name}" could not be reached at ${this.base} (${raw}). Is it running?`);
    }
    if (!res.ok) {
      const raw = (await res.text().catch(() => "")).slice(0, 300);
      const text = this.apiKey.length >= 4 ? raw.split(this.apiKey).join("[key hidden]") : raw;
      throw new MeaningError(
        res.status === 404
          ? `"${this.name}" has no model called "${this.model}" for embeddings, or does not offer embeddings at all. (${text})`
          : `"${this.name}" refused the request for fingerprints: HTTP ${res.status}. ${text}`,
      );
    }
    const body = (await res.json().catch(() => null)) as { data?: { index?: number; embedding?: number[] }[] } | null;
    const rows = body?.data;
    if (!Array.isArray(rows) || rows.length !== texts.length) {
      throw new MeaningError(`"${this.name}" answered the request for fingerprints in a form Cerberus does not know.`);
    }
    const out = new Array<Float32Array>(texts.length);
    rows.forEach((row, i) => {
      const at = typeof row.index === "number" && row.index >= 0 && row.index < texts.length ? row.index : i;
      if (!Array.isArray(row.embedding) || row.embedding.length === 0) {
        throw new MeaningError(`"${this.name}" answered the request for fingerprints in a form Cerberus does not know.`);
      }
      out[at] = unit(row.embedding);
    });
    return out;
  }

  async notes(texts: readonly string[], signal?: AbortSignal): Promise<Float32Array[]> {
    const out: Float32Array[] = [];
    for (let at = 0; at < texts.length; at += BATCH) {
      out.push(...(await this.ask(texts.slice(at, at + BATCH).map((t) => this.prefix.note + t), signal)));
    }
    return out;
  }

  async question(text: string, signal?: AbortSignal): Promise<Float32Array> {
    const [v] = await this.ask([this.prefix.question + text], signal);
    return v!;
  }
}

// ---- the stand-in, for tests -------------------------------------------------------

/**
 * Words the stand-in treats as meaning the same thing. It knows nothing
 * else about meaning. The lists are made up for tests and use no person or
 * fact from a shipped world or a test story.
 */
const STAND_IN_GROUPS: readonly (readonly string[])[] = [
  ["work", "job", "trade", "occupation", "career", "employed", "profession", "living"],
  ["dog", "terrier", "hound", "puppy", "spaniel", "mongrel"],
  ["money", "cash", "pounds", "coins", "savings", "wages"],
  ["home", "house", "cottage", "lodgings", "flat"],
  ["ill", "sick", "fever", "unwell", "ailing"],
  ["afraid", "frightened", "scared", "terrified", "fear"],
];

const STAND_IN_WIDTH = 96;

function bucket(word: string): number {
  let h = 2166136261;
  for (let i = 0; i < word.length; i++) {
    h ^= word.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % STAND_IN_WIDTH;
}

/**
 * A fingerprint made with no model: every word is dropped into a slot, and
 * words of one group share a slot. Texts with the same words, or with words
 * of the same group, come out close. Good for testing the plumbing and
 * nothing more.
 */
export class StandInEmbedder implements Embedder {
  readonly id = "standin:1";
  private readonly groupOf = new Map<string, string>();

  constructor() {
    for (const group of STAND_IN_GROUPS) for (const w of group) for (const stemmed of words(w)) this.groupOf.set(stemmed, `group:${group[0]}`);
  }

  private one(text: string): Float32Array {
    const v = new Float32Array(STAND_IN_WIDTH);
    for (const w of words(text)) v[bucket(this.groupOf.get(w) ?? w)]! += 1;
    return unit(v);
  }

  notes(texts: readonly string[]): Promise<Float32Array[]> {
    return Promise.resolve(texts.map((t) => this.one(t)));
  }

  question(text: string): Promise<Float32Array> {
    return Promise.resolve(this.one(text));
  }
}
