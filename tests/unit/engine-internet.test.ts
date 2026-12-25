// The one switch for the internet that Cerberus's two built-in models share.
//
// Search by meaning and Cerberus's own voice are run by the same program,
// which has a single switch for whether it may fetch a model's files, and
// reads it anew for every file. When each part set the switch for itself, one
// part starting its model in the first moments of the other's download shut
// the switch under it, and the download failed.
//
// Every test here runs the stand-in engine. Nothing is fetched from anywhere.

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { shutUnlessDownloading, whileDownloading } from "../../src/server/engine-internet.ts";
import { BUILTIN_MODELS, BuiltinEmbedder } from "../../src/server/memory/embedder.ts";
import { BuiltinVoice } from "../../src/server/voice/builtin.ts";
import { makeEngine, type StandInEngine, type StandInEngineOptions } from "../fixtures/standin-voice-engine.mjs";

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** Something that can be let finish, or made to fail, from outside. */
function held<T>(): { promise: Promise<T>; finish: (value: T) => void; fail: (err: Error) => void } {
  let finish!: (value: T) => void;
  let fail!: (err: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    finish = yes;
    fail = no;
  });
  return { promise, finish, fail };
}

describe("the engine's switch for the internet", () => {
  it("is open while a download runs, and shut when it is over, whichever way it went", async () => {
    const env = { allowRemoteModels: false };
    const good = held<string>();
    const first = whileDownloading(env, () => good.promise);
    expect(env.allowRemoteModels).toBe(true);
    good.finish("done");
    await expect(first).resolves.toBe("done");
    expect(env.allowRemoteModels).toBe(false);

    const bad = held<string>();
    const second = whileDownloading(env, () => bad.promise);
    expect(env.allowRemoteModels).toBe(true);
    bad.fail(new Error("the line dropped"));
    await expect(second).rejects.toThrow("the line dropped");
    expect(env.allowRemoteModels).toBe(false);
  });

  it("stays open until the last of two downloads is over", async () => {
    const env = { allowRemoteModels: false };
    const one = held<void>();
    const two = held<void>();
    const first = whileDownloading(env, () => one.promise);
    const second = whileDownloading(env, () => two.promise);
    one.fail(new Error("stopped"));
    await expect(first).rejects.toThrow("stopped");
    // The other is still fetching: the switch is not shut under it.
    expect(env.allowRemoteModels).toBe(true);
    two.finish();
    await second;
    expect(env.allowRemoteModels).toBe(false);
  });

  it("is shut by a start from files that are here, but not under a download", async () => {
    const env = { allowRemoteModels: true }; // left open by something
    shutUnlessDownloading(env);
    expect(env.allowRemoteModels).toBe(false);

    const job = held<void>();
    const download = whileDownloading(env, () => job.promise);
    shutUnlessDownloading(env);
    expect(env.allowRemoteModels).toBe(true);
    job.finish();
    await download;
    expect(env.allowRemoteModels).toBe(false);
  });

  it("counts each engine apart", async () => {
    const mine = { allowRemoteModels: false };
    const other = { allowRemoteModels: true };
    const job = held<void>();
    const download = whileDownloading(mine, () => job.promise);
    shutUnlessDownloading(other);
    expect(other.allowRemoteModels).toBe(false);
    expect(mine.allowRemoteModels).toBe(true);
    job.finish();
    await download;
  });

  it("is set nowhere else in Cerberus", () => {
    const src = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src");
    const setting = /allowRemoteModels\s*=(?!=)/;
    const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.(ts|tsx|mjs)$/.test(f));
    expect(files.length).toBeGreaterThan(100);
    const setters = files.filter((f) => setting.test(readFileSync(join(src, f), "utf8"))).map((f) => f.split("\\").join("/"));
    expect(setters).toEqual(["server/engine-internet.ts"]);
  });
});

// ---- the two models on one engine ----------------------------------------------------------

const MEANING = BUILTIN_MODELS[0]!;

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

interface Both {
  dir: string;
  engine: StandInEngine;
  voice: () => BuiltinVoice;
  meaning: () => BuiltinEmbedder;
}

/** One models folder and one engine, as a running Cerberus has, with each file taking a moment to arrive. */
function both(opts: StandInEngineOptions = {}): Both {
  const dir = mkdtempSync(join(tmpdir(), "cerberus-engine-"));
  dirs.push(dir);
  const engine = makeEngine({ fileMs: 15, meaningFiles: MEANING.files, ...opts });
  return {
    dir,
    engine,
    voice: () => new BuiltinVoice({ modelsDir: dir, runtime: async () => engine, fetch: engine.fetch }),
    meaning: () => new BuiltinEmbedder({ model: MEANING, modelsDir: dir, runtime: async () => engine }),
  };
}

/** Puts search by meaning's model in the folder, as an earlier download would have. */
function meaningIsHere(dir: string): void {
  for (const file of MEANING.files) {
    const to = join(dir, MEANING.id, file);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, `stand-in for ${file}`);
  }
}

describe("search by meaning and Cerberus's own voice, on one engine", () => {
  it("search by meaning starting in the first moments of the voice's download does not stop the download", async () => {
    const { dir, engine, voice: makeVoice, meaning } = both();
    meaningIsHere(dir);
    const voice = makeVoice();
    const search = meaning();

    voice.fetch();
    await wait(20);
    // The first of the voice's files is on its way. Search by meaning starts its model now.
    const print = await search.question("Where did she leave the key?");
    expect(print).toHaveLength(2);
    expect(voice.status().fetching).not.toBeNull();
    // It started while the internet was open for the voice, and asked only for files that are here.
    expect(engine.calls.meaning).toEqual([
      { what: "tokenizer", model: join(dir, MEANING.id), localOnly: true, remoteAllowed: true },
      { what: "model", model: join(dir, MEANING.id), localOnly: true, remoteAllowed: true },
    ]);

    await voice.settled();
    expect(voice.status().error).toBe("");
    expect(voice.downloaded()).toBe(true);
    expect(engine.env.allowRemoteModels).toBe(false);
  });

  it("the voice starting in the first moments of search by meaning's download does not stop the download", async () => {
    const { engine, voice: makeVoice, meaning } = both();
    // The voice is on this PC already, and Cerberus has been started again since.
    const earlier = makeVoice();
    earlier.fetch();
    await earlier.settled();
    expect(earlier.downloaded()).toBe(true);
    const voice = makeVoice();
    const search = meaning();
    expect(search.downloaded()).toBe(false);

    const download = search.download(() => {});
    await wait(20);
    // The first of its files is on its way. A line is read aloud now, which starts the voice's model.
    const spoken = await voice.speak("F1", "Hello there.");
    expect(spoken.bytes.length).toBeGreaterThan(44);
    const start = engine.calls.pipelines.at(-1)!;
    expect(start.localOnly).toBe(true);
    expect(start.remoteAllowed).toBe(true);

    await download;
    expect(search.downloaded()).toBe(true);
    expect(engine.env.allowRemoteModels).toBe(false);
  });

  it("one download failing does not shut the internet under the other", async () => {
    const { engine, voice: makeVoice, meaning } = both({ failAt: "config.json", failWith: "the line dropped" });
    const voice = makeVoice();
    const search = meaning();

    const download = search.download(() => {});
    await wait(20);
    voice.fetch();
    await voice.settled();
    expect(voice.status().error).toMatch(/the line dropped/);
    // Search by meaning's files are still arriving.
    expect(search.downloaded()).toBe(false);
    expect(engine.env.allowRemoteModels).toBe(true);

    await download;
    expect(search.downloaded()).toBe(true);
    expect(engine.env.allowRemoteModels).toBe(false);
  });

  it("with nothing downloading, a start shuts the internet and asks only for files that are here", async () => {
    const { dir, engine, meaning } = both();
    meaningIsHere(dir);
    engine.env.allowRemoteModels = true; // left open by something
    await meaning().question("Who knows?");
    expect(engine.calls.meaning.map((c) => [c.localOnly, c.remoteAllowed])).toEqual([
      [true, false],
      [true, false],
    ]);
    expect(engine.env.allowRemoteModels).toBe(false);
  });
});
