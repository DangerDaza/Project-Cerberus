// A stand-in for the program that runs Cerberus's own voice, and for the
// place its files come from. It writes small files where the real program
// would keep the model, and hums in place of speech. Nothing is fetched from
// anywhere, so no test ever downloads the real model or reaches the internet.
//
// The real program also runs search by meaning's model, and both share its
// one switch for the internet, which it reads anew for every file. So this
// stand-in reads its switch for every file too, and can stand in for search
// by meaning's model as well (the two "Auto" loaders at the bottom).
//
// The unit tests make engines of their own with `makeEngine`. The browser
// tests start Cerberus with CERBERUS_VOICE_ENGINE pointing here, and get the
// one made at the bottom of this file.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** The files the real model is made of, with a size to report for each, in bytes. */
export const MODEL_FILES = [
  ["config.json", 2_000],
  ["tokenizer.json", 6_000],
  ["tokenizer_config.json", 1_000],
  ["onnx/text_encoder.onnx", 433_000],
  ["onnx/text_encoder.onnx_data", 28_400_000],
  ["onnx/latent_denoiser.onnx", 398_000],
  ["onnx/latent_denoiser.onnx_data", 132_000_000],
  ["onnx/voice_decoder.onnx", 60_000],
  ["onnx/voice_decoder.onnx_data", 101_000_000],
];

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * @param {{
 *   fileMs?: number,        how long each of the model's files takes to arrive
 *   sayMs?: number,         how long a line takes to make
 *   soundMs?: number,       how long the hum for a line lasts
 *   failAt?: string,        the fetch stops with an error when it reaches this file
 *   failWith?: string,      what that error says
 *   failVoices?: number,    the voices' own files are answered with this status
 *   failSaying?: string,    making a line throws this
 *   skipFile?: string,      this file never arrives, though the fetch says it finished
 *   meaningFiles?: string[], the files search by meaning's model is made of, when this engine runs that too
 * }} opts
 */
export function makeEngine(opts = {}) {
  const calls = {
    /** Every time the model was asked for: what by, with what, and whether the internet was allowed just then. */
    pipelines: [],
    /** Every line made into sound. */
    said: [],
    /** Every address the voices' files were asked of. */
    fetched: [],
    disposed: 0,
    /** Every time search by meaning's model was asked for: which half, by what, and whether the internet was allowed just then. */
    meaning: [],
  };
  const env = { allowRemoteModels: false, allowLocalModels: true, localModelPath: "", cacheDir: null };

  const synth = Object.assign(
    async (text, options) => {
      calls.said.push({ text, style: Array.from(options.speaker_embeddings), steps: options.num_inference_steps, speed: options.speed });
      if (opts.sayMs) await wait(opts.sayMs);
      if (opts.failSaying) throw new Error(opts.failSaying);
      const rate = 44_100;
      const length = Math.round((rate * (opts.soundMs ?? 300)) / 1000);
      const audio = new Float32Array(length);
      const edge = rate * 0.03;
      for (let i = 0; i < length; i++) audio[i] = Math.sin((2 * Math.PI * 196 * i) / rate) * 0.15 * Math.min(1, i / edge, (length - i) / edge);
      return { audio, sampling_rate: rate };
    },
    {
      dispose: async () => {
        calls.disposed++;
      },
    },
  );

  async function pipeline(task, model, options) {
    calls.pipelines.push({ task, model, revision: options.revision, dtype: options.dtype, localOnly: options.local_files_only, cacheDir: options.cache_dir, remoteAllowed: env.allowRemoteModels });
    if (options.local_files_only) {
      // Asked for by its folder, as a model that is already here is.
      if (!existsSync(join(model, "config.json"))) throw new Error(`Unable to load the model from ${model}`);
      return synth;
    }
    const base = join(options.cache_dir, model, options.revision);
    for (const [file, size] of MODEL_FILES) {
      // As the real program does: the switch is read anew for every file.
      if (!env.allowRemoteModels) throw new Error(`\`env.allowRemoteModels=false\`, but attempted to load a remote file: ${file}.`);
      if (opts.failAt === file) throw new Error(opts.failWith ?? "fetch failed");
      if (opts.fileMs) await wait(opts.fileMs);
      options.progress_callback?.({ status: "progress", file, loaded: Math.round(size / 2), total: size });
      if (opts.skipFile === file) continue;
      const to = join(base, file);
      mkdirSync(dirname(to), { recursive: true });
      writeFileSync(to, `stand-in for ${file}`);
      options.progress_callback?.({ status: "progress", file, loaded: size, total: size });
    }
    return synth;
  }

  /** The voices' own files: eight numbers each, all the same, different for each voice. */
  async function fetchVoice(url) {
    calls.fetched.push(String(url));
    if (opts.failVoices) return new Response("not now", { status: opts.failVoices });
    const name = /\/voices\/([A-Z]\d)\.bin$/.exec(String(url))?.[1] ?? "";
    const mark = (name.startsWith("M") ? 10 : 0) + Number(name.slice(1) || 0);
    return new Response(new Float32Array(8).fill(mark).buffer);
  }

  // ---- search by meaning's model, run by the same program ----

  /** Looks for some of a model's files: in its folder when it is asked for by one, else from "the internet", under the same switch. */
  async function meaningFiles(what, files, model, options) {
    calls.meaning.push({ what, model, localOnly: options.local_files_only, remoteAllowed: env.allowRemoteModels });
    if (options.local_files_only) {
      for (const file of files) if (!existsSync(join(model, file))) throw new Error(`\`local_files_only=true\` and file was not found locally at "${join(model, file)}".`);
      return;
    }
    const base = join(options.cache_dir, model, options.revision);
    for (const file of files) {
      if (!env.allowRemoteModels) throw new Error(`\`env.allowRemoteModels=false\`, but attempted to load a remote file: ${file}.`);
      if (opts.fileMs) await wait(opts.fileMs);
      const to = join(base, file);
      mkdirSync(dirname(to), { recursive: true });
      writeFileSync(to, `stand-in for ${file}`);
      options.progress_callback?.({ status: "progress", file, loaded: 1000, total: 1000 });
    }
  }
  const all = opts.meaningFiles ?? [];
  const AutoTokenizer = {
    async from_pretrained(model, options) {
      await meaningFiles("tokenizer", all.filter((f) => !f.startsWith("onnx/")), model, options);
      return () => ({});
    },
  };
  const AutoModel = {
    async from_pretrained(model, options) {
      await meaningFiles("model", all.filter((f) => f.startsWith("onnx/")), model, options);
      // One fingerprint for each text, ready made.
      return async () => ({ sentence_embedding: { dims: [1, 2], data: [1, 0] } });
    },
  };

  return { env, pipeline, fetch: fetchVoice, AutoTokenizer, AutoModel, calls };
}

// The one the browser tests' Cerberus gets: each file takes a moment, so the screen is seen downloading.
const usual = makeEngine({ fileMs: 120, soundMs: 300 });
export const env = usual.env;
export const pipeline = usual.pipeline;
export const fetch = usual.fetch;
