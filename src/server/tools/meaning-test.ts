// Does search by meaning find notes the word search misses? Scored against
// finished runs of the long memory test, with no story AI and no requests to
// anyone: the only model is the small one that makes the fingerprints, and it
// runs on this PC.
//
//   npm run meaning-test -- <world file> [more world files]
//       scores each saved run (a world left behind by `npm run memory-test`)
//   npm run meaning-test -- --stand-in
//       a free dry run with no model at all: plays the story with the scripted
//       stand-in and scores it with the stand-in fingerprints. It proves the
//       tool works, and nothing about meaning.
//
//   --model <name>      which built-in model (default: the first Cerberus knows)
//   --models <folder>   where the model's files are (default: the models folder
//                       under Cerberus's data folder)
//   --lines <n>         how many notes meaning may add (default: the app's rule)
//   --stands-out <n>    how far a note must stand out (default: the app's rule)
//   --without-found-by  leave out the words a note is "also found by"
//   --json <file>       also write every question's numbers to a file
//   --sweep             after the report, try every setting of the rule and
//                       print one line for each
//   --download          fetch the model's files first if they are not on this
//                       PC (about 90 MB, from huggingface.co)
//
// A world file is copied before it is opened, so the saved run is left
// exactly as it was. Nothing is downloaded unless --download is given: if the
// model is not on this PC, the tool says so and stops.

import "../quiet.ts";

import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import type { Embedder } from "../memory/embedder.ts";
import type { MeaningRule } from "../memory/meaning.ts";
import type { MeaningAsk, MeaningReport } from "./meaningtest.ts";
import type { StoryScript } from "./scripted.ts";

const { AppDb } = await import("../db/appdb.ts");
const { WorldDb } = await import("../db/worlddb.ts");
const { Worlds } = await import("../db/worlds.ts");
const { Play } = await import("../play.ts");
const { BuiltinEmbedder, builtinModel, BUILTIN_MODELS, MeaningError, StandInEmbedder } = await import("../memory/embedder.ts");
const { MEANING_RULE } = await import("../memory/meaning.ts");
const { MEMORY_LINES } = await import("../memory/recall.ts");
const { scoreMeaning, tally } = await import("./meaningtest.ts");
const { playScript } = await import("./scripted.ts");
const { projectRoot } = await import("./toolkit.ts");

const argv = process.argv.slice(2);
const valued = new Set(["--model", "--models", "--lines", "--stands-out", "--json"]);
const flags = new Map<string, string>();
const files: string[] = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (valued.has(a)) flags.set(a, argv[++i] ?? "");
  else if (a.startsWith("--")) flags.set(a, "yes");
  else files.push(a);
}
const standIn = flags.has("--stand-in");

function stop(message: string): never {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}

const script = JSON.parse(readFileSync(join(projectRoot, "tests", "fixtures", "memory-story.json"), "utf8")) as StoryScript;
const harder = (JSON.parse(readFileSync(join(projectRoot, "tests", "fixtures", "meaning-questions.json"), "utf8")) as { questions: Record<string, string[]> }).questions;
const number = (flag: string, fallback: number): number => {
  const n = Number(flags.get(flag));
  return flags.has(flag) && Number.isFinite(n) && n >= 0 ? n : fallback;
};
const rule: MeaningRule = { lines: Math.round(number("--lines", MEANING_RULE.lines)), standsOut: number("--stands-out", MEANING_RULE.standsOut) };

let embedder: Embedder;
let modelLine: string;
if (standIn) {
  embedder = new StandInEmbedder();
  modelLine = "the stand-in (no model: it only knows a few words that mean the same)";
} else {
  const wanted = flags.get("--model");
  if (wanted && !BUILTIN_MODELS.some((m) => m.id === wanted)) stop(`Cerberus has no built-in model called "${wanted}". It knows: ${BUILTIN_MODELS.map((m) => m.id).join(", ")}.`);
  const model = builtinModel(wanted ?? "");
  const modelsDir = resolve(flags.get("--models") ?? join(process.env.CERBERUS_DATA ?? join(projectRoot, "data"), "models"));
  const builtin = new BuiltinEmbedder({ model, modelsDir });
  if (!builtin.downloaded()) {
    if (!flags.has("--download")) {
      stop(`The model "${model.id}" is not in ${modelsDir}.\n  Download it in Cerberus, in Settings under Search by meaning, run this again with --download, or point --models at the folder that holds it.`);
    }
    console.log(`\n  Fetching "${model.id}" (about ${model.megabytes} MB) into ${modelsDir} ...`);
    let shown = -1;
    try {
      await builtin.download((p) => {
        const tenth = p.total > 0 ? Math.floor((10 * p.loaded) / p.total) : 0;
        if (tenth === shown) return;
        shown = tenth;
        console.log(`    ${(p.loaded / 1_000_000).toFixed(0)} of ${(p.total / 1_000_000).toFixed(0)} MB`);
      });
    } catch (err) {
      stop(err instanceof Error ? err.message : String(err));
    }
    if (!builtin.downloaded()) stop(`The download finished, but the model's files are not where Cerberus looks for them under ${modelsDir}.`);
    console.log("  Done.");
  }
  embedder = builtin;
  modelLine = `${model.id} (${model.dtype}), running on this PC`;
}

// The saved runs to score, each opened from a copy.
const scratch = mkdtempSync(join(tmpdir(), "cerberus-meaning-test-"));
const runs: { name: string; world: InstanceType<typeof WorldDb> }[] = [];
let cleanUp = (): void => {};
if (standIn) {
  process.env.CERBERUS_STANDIN_DELAY_MS = "0";
  const app = new AppDb(join(scratch, "app.db"));
  const row = app.createConnection({ name: "Stand-in", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false });
  app.setNarrator({ ...app.getNarrator(), connectionId: row.id });
  const worlds = new Worlds(join(scratch, "worlds"));
  const play = new Play(app);
  play.notes.headsAsleep = true;
  const played = await playScript(play, worlds, script, { standIn: true });
  runs.push({ name: "the stand-in's own run", world: worlds.get(played.worldId)! });
  cleanUp = () => {
    play.stopAll();
    worlds.closeAll();
    app.db.close();
  };
} else {
  if (files.length === 0) stop("Give the path of at least one world file left by `npm run memory-test`, or use --stand-in for a dry run.");
  files.forEach((file, i) => {
    const copy = join(scratch, `${i}-${basename(file)}`);
    try {
      copyFileSync(resolve(file), copy);
    } catch (err) {
      stop(`That world file could not be read: ${file}\n  ${err instanceof Error ? err.message : String(err)}`);
    }
    runs.push({ name: basename(file), world: new WorldDb(`run-${i}`, copy) });
  });
}

const pct = (n: number, of: number): string => (of === 0 ? "" : ` (${Math.round((100 * n) / of)}%)`);
const lines: string[] = [
  "Search by meaning, scored against finished runs of the long memory test",
  "",
  `Fingerprints by:  ${modelLine}`,
  `The rule:         the word search hands over ${MEMORY_LINES} notes as always; meaning may add up to ${rule.lines} more that stand out by ${rule.standsOut} spreads`,
  flags.has("--without-found-by") ? 'The words a note is "also found by" are left out of the word search.' : "",
].filter((l, i) => l !== "" || i === 1);
// How long the model takes to wake, which the first reply after a start would otherwise pay for.
if (!standIn) {
  const before = performance.now();
  try {
    await embedder.question("wake");
  } catch (err) {
    stop(err instanceof Error ? err.message : String(err));
  }
  lines.push(`Waking the model took ${((performance.now() - before) / 1000).toFixed(1)} s.`);
}
const everything: { run: string; report: MeaningReport }[] = [];
const sum = { story: [0, 0, 0, 0], harder: [0, 0, 0, 0] };

for (const run of runs) {
  let report: MeaningReport;
  try {
    report = await scoreMeaning(run.world, script, embedder, { harder, rule, withoutFoundBy: flags.has("--without-found-by") });
  } catch (err) {
    if (err instanceof MeaningError) stop(err.message);
    throw err;
  }
  everything.push({ run: run.name, report });
  lines.push("", `${run.name}: ${report.notesOnRecord} notes`);
  lines.push(`  Fingerprinting every note took ${(report.notesMs / 1000).toFixed(1)} s in all; one question takes ${report.questionMs.toFixed(1)} ms.`);
  for (const kind of ["story", "harder"] as const) {
    const t = tally(report.asks, kind);
    if (t.asked === 0) continue;
    const label = kind === "story" ? "The story's own questions" : "Harder questions, written to avoid the fact's words";
    lines.push(
      `  ${label}: ${t.asked}${kind === "harder" ? `, of which ${t.noSharedWord} share no word at all with the note that answers them` : ""}`,
      `    A note that states the fact is handed over, by words alone:   ${t.words}${pct(t.words, t.asked)}`,
      `    ... and with search by meaning added:                         ${t.both}${pct(t.both, t.asked)}`,
      `    Found by words and lost with meaning added:                   ${t.lost}   (must be 0)`,
      `    Notes added by meaning, for each question on average:         ${t.addedPerQuestion.toFixed(1)}   (${t.addedRight} of all ${t.added} state the fact asked about)`,
    );
    sum[kind][0]! += t.asked;
    sum[kind][1]! += t.words;
    sum[kind][2]! += t.both;
    sum[kind][3]! += t.lost;
  }
  const still = report.asks.filter((a) => a.kind === "harder" && a.both !== "memory" && a.noted);
  if (still.length > 0 && flags.has("--show-missed")) {
    lines.push("    Still not handed over:");
    for (const a of still) lines.push(`      ${a.id}  ${a.question}   (by meaning it comes ${a.meaningRank ?? "nowhere"}${a.standsOut === null ? "" : `, standing out by ${a.standsOut.toFixed(1)}`})`);
  }
}

if (runs.length > 1) {
  lines.push("", "All runs together");
  for (const kind of ["story", "harder"] as const) {
    const [asked, words, both, lost] = sum[kind] as [number, number, number, number];
    lines.push(`  ${kind === "story" ? "The story's own questions" : "Harder questions"}: by words alone ${words} of ${asked}${pct(words, asked)}; with meaning ${both} of ${asked}${pct(both, asked)}; lost ${lost}`);
  }
}

// Every setting of the rule, from fingerprints made once.
if (flags.has("--sweep")) {
  const notes = new Map<string, Float32Array>();
  const questions = new Map<string, Float32Array>();
  const remembering: Embedder = {
    id: embedder.id,
    async notes(texts) {
      const missing = [...new Set(texts.filter((t) => !notes.has(t)))];
      if (missing.length > 0) (await embedder.notes(missing)).forEach((v, i) => notes.set(missing[i]!, v));
      return texts.map((t) => notes.get(t)!);
    },
    async question(text) {
      if (!questions.has(text)) questions.set(text, await embedder.question(text));
      return questions.get(text)!;
    },
  };
  lines.push("", "Every setting of the rule, all runs together", "  may add   stands out by   harder found   story's own   lost   added to a harder question");
  for (const most of [4, 6, 8, 12]) {
    for (const standsOut of [1, 1.25, 1.5, 1.75, 2, 2.5]) {
      const got = { harder: 0, harderAsked: 0, story: 0, storyAsked: 0, lost: 0, added: 0 };
      for (const run of runs) {
        const report = await scoreMeaning(run.world, script, remembering, { harder, rule: { lines: most, standsOut }, withoutFoundBy: flags.has("--without-found-by") });
        const h = tally(report.asks, "harder");
        const st = tally(report.asks, "story");
        got.harder += h.both;
        got.harderAsked += h.asked;
        got.story += st.both;
        got.storyAsked += st.asked;
        got.lost += h.lost + st.lost;
        got.added += h.added;
      }
      lines.push(
        `  ${String(most).padEnd(9)} ${String(standsOut).padEnd(15)} ${`${got.harder} of ${got.harderAsked}`.padEnd(14)} ${`${got.story} of ${got.storyAsked}`.padEnd(13)} ${String(got.lost).padEnd(6)} ${(got.harderAsked === 0 ? 0 : got.added / got.harderAsked).toFixed(1)}`,
      );
    }
  }
}

console.log(`\n${lines.map((l) => `  ${l}`).join("\n")}\n`);
const jsonFile = flags.get("--json");
if (jsonFile) {
  const rows: (MeaningAsk & { run: string })[] = everything.flatMap((e) => e.report.asks.map((a) => ({ run: e.run, ...a })));
  writeFileSync(resolve(jsonFile), `${JSON.stringify({ embedder: embedder.id, rule, rows }, null, 1)}\n`);
  console.log(`  Every question's numbers are saved in ${resolve(jsonFile)}\n`);
}
for (const run of runs) if (!standIn) run.world.close();
cleanUp();
process.exit(sum.story[3]! + sum.harder[3]! === 0 ? 0 : 1);
