// Does Cerberus's own voice work on this PC, and how fast is it?
//
// It reads a few made-up lines with the model that is on this PC and says,
// for each, how long the reading took to make against how long it lasts when
// played. No story is opened and nothing is sent to anyone.
//
//   npm run voice-test
//       reads three lines in two of its voices
//   --all-voices        reads the short line in each of the ten voices as well
//   --out <folder>      also writes every line as a sound file, to listen to
//   --models <folder>   where the model's files are (default: the models folder
//                       under Cerberus's data folder)
//   --download          fetch the model's files first if they are not on this
//                       PC (about 263 MB, from huggingface.co)
//   --stand-in          a dry run with no model at all: a stand-in hums. It
//                       proves the tool works, and nothing about the voice.
//
// Nothing is downloaded unless --download is given: if the model is not on
// this PC, the tool says so and stops. The model's makers let it be used
// under a licence with a list of uses it forbids, which Cerberus shows in
// Settings, under Voices, before its own download; --download here stands for
// having read that list.

import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { BUILTIN_VOICES } from "../../shared/voice.ts";
import { BUILTIN_VOICE_MODEL, BuiltinVoice, engineFrom } from "../voice/builtin.ts";
import { projectRoot } from "./toolkit.ts";

const argv = process.argv.slice(2);
const valued = new Set(["--out", "--models"]);
const flags = new Map<string, string>();
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (valued.has(a)) flags.set(a, argv[++i] ?? "");
  else if (a.startsWith("--")) flags.set(a, "yes");
}

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

const LINES: readonly [string, string][] = [
  ["short", "The rain had not let up since morning."],
  ["medium", 'She set the lamp down on the sill and looked out at the yard. "You are late," she said, without turning round. "Sit down. The kettle has only just boiled."'],
  [
    "long",
    "Nobody at the table spoke for a while. The wind found the gap under the door and worried at the candle, and somewhere below them a cart went by on the wet stones, slowly, as if its driver had nowhere to be. When the sound of it had gone, the old man folded his hands and began again.",
  ],
];

const standIn = flags.has("--stand-in");
const modelsDir = standIn ? mkdtempSync(join(tmpdir(), "cerberus-voice-test-")) : resolve(flags.get("--models") ?? join(process.env.CERBERUS_DATA ?? join(projectRoot, "data"), "models"));
const voice = new BuiltinVoice({ modelsDir, ...(standIn ? await engineFrom(join(projectRoot, "tests", "fixtures", "standin-voice-engine.mjs")) : {}) });
const model = BUILTIN_VOICE_MODEL;

if (standIn) console.log("A dry run with a stand-in that hums. It proves the tool works, and nothing about the voice.\n");
if (!voice.status().installed) stop('The part of Cerberus that runs its own voice is not installed. Run "npm install" in the Cerberus folder first.');

if (!voice.downloaded()) {
  if (!standIn && !flags.has("--download")) {
    stop(`The voice's model ("${model.id}") is not in ${modelsDir}.\n  Download it in Cerberus, in Settings under Voices, run this again with --download, or point --models at the folder that holds it.`);
  }
  console.log(`Downloading ${model.label} (about ${model.megabytes} MB) into ${modelsDir} ...`);
  const started = Date.now();
  voice.fetch();
  let last = -1;
  const watch = setInterval(() => {
    const now = voice.status().fetching;
    const mb = now ? Math.round(now.loaded / 1_000_000) : 0;
    if (now && mb !== last && mb % 20 === 0) console.log(`  ${mb} MB`);
    last = mb;
  }, 500);
  await voice.settled();
  clearInterval(watch);
  const after = voice.status();
  if (!after.downloaded) stop(`The download did not finish: ${after.error || "no reason was given."}`);
  console.log(`Downloaded in ${((Date.now() - started) / 1000).toFixed(1)} s.\n`);
}

const outDir = flags.has("--out") ? resolve(flags.get("--out") || "voice-test") : null;
if (outDir) mkdirSync(outDir, { recursive: true });

const jobs: [string, string, string][] = [];
for (const who of ["F1", "M1"]) for (const [name, text] of LINES) jobs.push([who, name, text]);
if (flags.has("--all-voices")) for (const v of BUILTIN_VOICES) if (v.id !== "F1" && v.id !== "M1") jobs.push([v.id, "short", LINES[0]![1]]);

console.log(`${model.label}, from ${modelsDir}`);
console.log("voice  line     letters   made in   lasts    against speaking");
let made = 0;
let lasted = 0;
let first = true;
for (const [who, name, text] of jobs) {
  let found: { ms: number; soundMs: number; warm: boolean };
  try {
    found = await voice.measure(who, text);
  } catch (err) {
    stop(`${who}, the ${name} line: ${err instanceof Error ? err.message : String(err)}`);
  }
  const pace = found.ms > 0 ? `${(found.soundMs / found.ms).toFixed(1)} times as fast` : "too quick to time";
  console.log(
    `${who.padEnd(6)} ${name.padEnd(8)} ${String(text.length).padStart(7)}   ${(found.ms / 1000).toFixed(2).padStart(6)} s  ${(found.soundMs / 1000).toFixed(2).padStart(5)} s   ${pace}${first ? "  (includes starting the model)" : ""}`,
  );
  // The first line pays for starting the model, so it is left out of the sum.
  if (!first) {
    made += found.ms;
    lasted += found.soundMs;
  }
  first = false;
  if (outDir) writeFileSync(join(outDir, `${who}-${name}.wav`), (await voice.speak(who, text)).bytes);
}
if (made > 0) console.log(`\nAfter the first line: ${(lasted / 1000).toFixed(1)} s of speech made in ${(made / 1000).toFixed(1)} s, ${(lasted / made).toFixed(1)} times as fast as it is spoken.`);
if (outDir) console.log(`The lines are in ${outDir}, to listen to.${standIn ? " (They are hums.)" : ""}`);
await voice.forget();
