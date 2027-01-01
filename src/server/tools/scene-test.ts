// The five test scenes, with the AI you have set up in Settings.
//
//   npm run scenes                         plays all five twice and sets them beside the test before
//   ... -- --name "after scene focus"      what to call this run, for the next one's table
//   ... -- --only tavern,returns           only some: tavern, streak, innkeeper, returns, mystery
//   ... -- --times 3                       how often each is played (1 to 10)
//   ... -- --against path/to/scenes.json   the run to compare with, in place of the newest
//   ... -- --truth                         with the truth file on: the mystery has its answer and clues
//   ... -- --truth-made                    the same, but the app thinks the mystery up, and the file shows what it was
//   ... -- --unmarked                      plays and counts, and asks no judges
//   ... -- --stand-in                      a free dry run with no AI, in a throwaway folder
//   ... -- --yes                           without asking first
//
// It plays in its own folder, data/scenes. Change one thing at a time between
// two runs, and read the scenes themselves before trusting a number.

import "../quiet.ts";

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
// First: it brings the app in the order the app itself does.
import { confirm, openBench, projectRoot, show } from "./toolkit.ts";
import { panelFor, panelLines, type Panel } from "./judges.ts";
import { compareLines, markScene, playScene, transcript, type SceneTest, type TestScene } from "./scenes.ts";
import { setTruth } from "../rules/truth.ts";
import { MysteryMaker } from "../truthmaking.ts";
import { ScriptStopped } from "./scripted.ts";

const argv = process.argv.slice(2);
const args = new Set(argv);
const after = (flag: string): string | undefined => {
  const i = argv.indexOf(flag);
  return i < 0 ? undefined : argv[i + 1];
};
const standIn = args.has("--stand-in");
const times = Math.min(10, Math.max(1, Math.round(Number(after("--times") ?? 2)) || 2));
const all = (JSON.parse(readFileSync(join(projectRoot, "tests", "fixtures", "test-scenes.json"), "utf8")) as { scenes: TestScene[] }).scenes;
const only = after("--only")?.split(",").map((k) => k.trim());
const unknown = only?.find((k) => !all.some((s) => s.key === k));
if (unknown !== undefined) {
  console.error(`\n  There is no scene called ${unknown}. They are: ${all.map((s) => s.key).join(", ")}.\n`);
  process.exit(1);
}
const truth = args.has("--truth-made") ? "made" : args.has("--truth") ? "written" : undefined;
const scenes = all.filter((s) => !only || only.includes(s.key));

const bench = openBench("scenes", { standIn, heads: true });
const { app, play, worlds, dataDir } = bench;
setTruth(app, truth !== undefined);
const maker = new MysteryMaker(app);
// A world of the test's own, so what was turned down may be read: it is how the rules get better.
const turnedDown: string[] = [];
maker.onRefused = (plan, why) => turnedDown.push(`==== A mystery that was sent back\n\n${plan.trim()}\n\n${why.map((w) => `- ${w}`).join("\n")}`);
const replies = times * scenes.reduce((n, s) => n + 1 + s.scenes.reduce((m, x) => m + x.turns.length, 0), 0);
const marks = args.has("--unmarked") || standIn ? 0 : times * scenes.reduce((n, s) => n + s.asks.length, 0);
if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n");
    bench.close(1);
  }
  console.log(`\n  The test scenes, with "${bench.narrator!.name}" (${bench.narratorModel}).\n  ${scenes.length} scenes, ${times} times each: ${replies} replies with their notes${marks > 0 ? `, and ${marks} questions for the judges` : ""}.\n  In its own folder:\n  ${dataDir}\n`);
  if (!(await confirm(args))) bench.close(0);
}

/** The newest test saved in this folder, or the one named. */
function earlier(): SceneTest | null {
  const named = after("--against");
  const file = named ? resolve(named) : readdirSync(dataDir).filter((f) => /^scenes-.*\.json$/.test(f)).sort().map((f) => join(dataDir, f)).at(-1);
  return file ? (JSON.parse(readFileSync(file, "utf8")) as SceneTest) : null;
}
const before = earlier();

const test: SceneTest = { name: after("--name") ?? bench.stamp, at: new Date().toISOString(), model: bench.narratorModel, runs: [] };
let stopped: ScriptStopped | null = null;
let done = 0;
try {
  for (const s of scenes) {
    for (const head of ["evil", "chaos"] as const) app.setHead(head, { ...app.getHead(head), enabled: s.heads });
    for (let run = 1; run <= times; run++) {
      test.runs.push(
        await playScene(play, worlds, s, run, () => {
          done += 1;
          if (!standIn) process.stdout.write(`\r  ${done} replies   `);
        }, { truth, maker }),
      );
    }
  }
} catch (err) {
  if (!(err instanceof ScriptStopped)) throw err;
  stopped = err;
}

let panel: Panel | null = null;
if (marks > 0 && test.runs.length > 0) {
  panel = await panelFor(app);
  for (const r of test.runs) await markScene(panel, scenes.find((s) => s.key === r.key)!, r);
}

const lines = [
  ...(standIn ? ["A dry run with the scripted stand-in. Its numbers mean nothing.", ""] : []),
  ...(stopped ? [`Stopped early: ${stopped.message}. ${stopped.detail}`, ""] : []),
  ...(before && before.model !== test.model ? [`The earlier run used another AI (${before.model}), so a difference may be the AI's.`, ""] : []),
  ...(panel ? [...panelLines(panel), ""] : []),
  ...compareLines(scenes, test, before),
  `Cost, where the AI says: ${bench.cost()} in this folder so far. ${bench.minutes()} minutes.`,
];
show(lines);
const base = join(dataDir, `scenes-${bench.stamp}`);
writeFileSync(`${base}.json`, JSON.stringify(test, null, 1));
writeFileSync(`${base}.txt`, `${lines.join("\n")}\n\n${[transcript(scenes, test), ...turnedDown].join("\n\n")}\n`);
console.log(`  Saved in ${base}.txt, and for the next run to compare with in ${base}.json\n`);
bench.close(stopped ? 1 : 0);
