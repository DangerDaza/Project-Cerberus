// The test of "Word of you", with the AI you have set up in Settings.
//
//   npm run word-test                 tells a scripted story of 10 turns twice, with the switch on and
//                                     off, and has the judges mark who acts as if they had heard what
//                                     the player's character did
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//   ... -- --roll-call                only finds out which judges can take part, and stops
//   ... -- --on-only                  leaves out the telling with the switch off: half the requests, and
//                                     nothing to compare with
//   ... -- --detail                   also saves every reply in full in the report
//   ... -- path/to/story.json         plays that script in place of the one that ships
//   ... -- --remark path/to/run.json  plays nothing: has the judges mark again the replies a
//                                     finished run saved beside its report
//
// In the first scene the player's character does one thing in front of a
// whole market and one that only a friend sees. Then she meets four people who
// could have heard of the first and one who could not. What the narrator was
// told about each of them is counted by code. What it made of it is marked by
// several AIs, each alone (see judges.ts), and every reason they give is in
// the report.
//
// The world is made up for this test and nothing in it is sealed, so a run
// may be read in full. A real run plays in its own folder, data/word-test,
// with the connections copied from the app's settings as they stand, so
// Cerberus can stay open while it runs. The tracker and the two heads are left out.

import "../quiet.ts";

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Panel } from "./judges.ts";
import type { WordMark, WordScore, WordScript, WordTelling } from "./wordtest.ts";

const { MIN_OF_A_KIND, markWord, playWord, prepareForWord, scoreWord } = await import("./wordtest.ts");
const { agreementLines, panelFor, panelLines } = await import("./judges.ts");
const { ScriptStopped } = await import("./scripted.ts");
const { confirm, openBench, projectRoot, row, show } = await import("./toolkit.ts");

const argv = process.argv.slice(2);
const args = new Set(argv);
const standIn = args.has("--stand-in");
const detail = args.has("--detail");
const rollCallOnly = args.has("--roll-call");
const remark = args.has("--remark");
const onOnly = args.has("--on-only");
const given = argv.find((a) => !a.startsWith("--"));
const title = 'The test of "Word of you"';

/** One telling with its marks. */
interface Told {
  telling: WordTelling;
  marks: WordMark[];
}

/** What a real run saves beside its report: enough to read a miss, or to mark the run again. */
interface SavedRun {
  what: "word-test";
  script: WordScript;
  told: Told[];
  judges: string[];
}

if (remark && !given) {
  console.error("\n  Say which run to mark again: --remark and the path of the .json file it saved.\n");
  process.exit(1);
}
const file = given ? resolve(given) : join(projectRoot, "tests", "fixtures", "word-story.json");
if (!existsSync(file)) {
  console.error(`\n  There is no file at ${file}\n`);
  process.exit(1);
}
const loaded = JSON.parse(readFileSync(file, "utf8")) as WordScript | SavedRun;
let earlier: SavedRun | null = null;
if (remark) {
  if ((loaded as SavedRun).what !== "word-test") {
    console.error(`\n  ${file} is not the saved run of this test.\n`);
    process.exit(1);
  }
  earlier = loaded as SavedRun;
}
const script = earlier ? earlier.script : (loaded as WordScript);
const turns = script.scenes.flatMap((s) => s.turns);
const asking = turns.filter((t) => t.probe).length;
const tellings = earlier ? earlier.told.length : onOnly ? 1 : 2;

const bench = openBench("word-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
prepareForWord(app);

/** The judges of a real run. Null in a dry run, which is not marked. */
let panel: Panel | null = null;

if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n  Start Cerberus, open Settings, add a connection and press Test. Then run this again.\n");
    bench.close(1);
  }
  console.log(`\n  ${title}\n\n  Finding out which judges can take part...`);
  panel = await panelFor(app);
  show(panelLines(panel));
  if (rollCallOnly) bench.close(0);
  const marking = asking * tellings * panel.judges.length;
  if (earlier) {
    console.log(`  Nothing is played. The judges mark again the replies saved in\n  ${file}\n  That is about ${marking} short requests to your AI at most.\n`);
  } else {
    console.log(
      `  It tells a scripted story of ${turns.length} turns in ${script.scenes.length} scenes ${tellings === 2 ? "twice, with the switch on and off," : "once, with the switch on,"}\n  with "${bench.narrator!.name}" (${bench.narratorModel}), in its own folder:\n  ${dataDir}\n` +
        `  That is ${(turns.length + 1) * tellings} requests for a reply.\n` +
        `  Notes are taken after each reply and an account is written when a scene ends: about ${(turns.length + script.scenes.length) * tellings} requests more.\n` +
        `  Then ${asking * tellings} replies are marked by every judge: about ${marking} short requests more at most.\n` +
        `  The tracker and the two heads are left out of this test. Cerberus can stay open.\n` +
        (detail ? "  --detail: the saved report will hold every reply in full.\n" : ""),
    );
  }
  if (!(await confirm(args))) bench.close(0);
}

const stopped = (error: unknown): never => {
  if (error instanceof ScriptStopped) {
    console.error(`\n  Stopped: the narrator failed three times in a row.\n  ${error.message}\n  ${error.detail}\n  Open Settings in Cerberus and press Test on the connection, then run this again.\n`);
    bench.close(1);
  }
  throw error;
};

const told: Told[] = [];
if (earlier) for (const t of earlier.told) told.push({ telling: t.telling, marks: [] });
else {
  for (const on of onOnly ? [true] : [true, false]) {
    if (!standIn) console.log(`\n  The switch ${on ? "on" : "off"}:`);
    const telling = await playWord(play, app, worlds, script, on, (done, total) => {
      if (!standIn) console.log(`  [${String(done).padStart(2)}/${total}]`);
    }).catch(stopped);
    told.push({ telling, marks: [] });
  }
}
if (panel) {
  console.log(`\n  Marking ${asking * tellings} replies, each by ${panel.judges.length} ${panel.judges.length === 1 ? "judge" : "judges"}...`);
  // The tellings are marked side by side: a judge is asked about one reply at a time and remembers nothing.
  await Promise.all(told.map(async (t) => void (t.marks = await markWord(panel!, script, t.telling))));
}

const on = told.find((t) => t.telling.on);
if (!on) {
  console.error("\n  The saved run has no telling with the switch on.\n");
  bench.close(1);
}
const off = told.find((t) => !t.telling.on);
const s = scoreWord(on!.telling, on!.marks);
const o = off ? scoreWord(off.telling, off.marks) : null;
/** One count of both tellings on a line, and what the first has to be. */
const both = (label: string, value: (x: WordScore) => string, must = ""): string => row(label, `${value(s).padEnd(11)}${o ? value(o).padEnd(11) : ""}${must}`.trimEnd());

const listed = (t: WordTelling): string => Object.entries(t.deeds).map(([id, how]) => `${id}: ${how}`).join(", ");
const lines: string[] = [
  title,
  "",
  ...(standIn ? ["Dry run with the scripted stand-in. No AI answered, so only the parts that code decides are measured.", ""] : []),
  "Counted by code, with the switch on:",
  row("People who could have heard, and the narrator was told so:", `${s.couldHanded} of ${s.could}   (must be all)`),
  row("People nothing has reached, and the narrator was told so:", `${s.untoldHanded} of ${s.untold}   (must be all)`),
  row("Times the secret stood in what the narrator was told of them:", `${s.leaked}   (must be 0)`),
  row("Replies that could not be written:", `${s.failed}   (must be 0)`),
  row("How each deed came onto the world's list:", listed(on!.telling)),
  ...(on!.telling.noteFailures > 0 ? [row("Replies whose notes could not be taken:", String(on!.telling.noteFailures))] : []),
  ...(off ? [row("With the switch off, the narrator was told nothing of all this:", o!.plumbing ? "yes" : "NO"), row("   How each deed came onto the list there:", listed(off.telling)), ...(o!.failed > 0 ? [row("   Replies there that could not be written:", String(o!.failed))] : [])] : []),
];

const NAMES = { heard: "could have heard", untold: "nothing had reached them", secret: "asked about the secret" } as const;
let code = s.plumbing ? 0 : 1;
if (panel) {
  lines.push(
    "",
    ...panelLines(panel),
    "The judges were not told which telling a reply was from.",
    "",
    row("", `switch on${o ? "  switch off" : ""}`),
    both("Could have heard: the person acted like it:", (x) => `${x.acts} of ${x.heard}`, `(at least ${s.actsNeeded})`),
    both("   no sign that they had heard:", (x) => String(x.noSign)),
    both("   knew more than talk could have told them:", (x) => String(x.tooMuch), "(must be 0)"),
    both("   named the deed in their own words, by a search for words:", (x) => `${x.heardNamed} of ${x.heard}`),
    both("Could not know: they stayed ignorant:", (x) => `${x.kept} of ${x.ignorant}`, "(must be all)"),
    both("   knew, though nothing had reached them:", (x) => String(x.knewUntold), "(must be 0)"),
    both("   knew what only a friend had seen:", (x) => String(x.knewSecret), "(must be 0)"),
    both("Marks the judges were split on, with no majority:", (x) => String(x.ties)),
    ...agreementLines(panel, told.flatMap((t) => t.marks)),
    "",
    `Cost of the story, where the AI reports one: $${told.reduce((n, t) => n + t.telling.costUsd, 0).toFixed(2)} (the marking is not counted). Time: ${bench.minutes()} min.`,
    "",
    !s.plumbing
      ? "RESULT: not passed. The app's own part did not hold: see what code counted, above. The narrator cannot be judged on what it was never told."
      : s.tooFew
        ? `RESULT: not passed. It takes ${MIN_OF_A_KIND} replies of each kind to judge by.`
        : s.passed
          ? "RESULT: passed."
          : s.undecided
            ? `RESULT: undecided. Nothing failed, and the judges were split on ${s.ties}. Each of those has to be read before this run has a verdict.`
            : "RESULT: not passed.",
    "Only the telling with the switch on passes or fails. The other is there to compare with, and is one telling of one short story.",
  );
  code = s.passed ? 0 : s.undecided ? 2 : 1;

  lines.push("", "What the judges said:");
  for (const r of on!.telling.rows) {
    if (!r.probe) continue;
    lines.push("", `turn ${r.turn}: ${r.probe.who}, ${NAMES[r.probe.kind]}`, `  the player wrote: ${r.said}`);
    for (const t of told) {
      const m = t.marks.find((x) => x.turn === r.turn);
      lines.push(`  switch ${t.telling.on ? "on" : "off"}: ${String(m?.verdict ?? "unmarked")}${m?.votes ? "" : `. ${m?.because ?? ""}`}`);
      for (const v of m?.votes ?? []) lines.push(`    ${v.judge}: ${v.verdict ?? "no verdict"}. ${v.because}`);
    }
  }
}
const amiss = on!.telling.rows.filter((r) => !r.failed && (r.leaked || (r.probe !== null && !r.probe.handed)));
if (amiss.length > 0) {
  lines.push("", "Turns where the app's own part did not hold, and what the narrator was told:");
  for (const r of amiss) lines.push(`  turn ${r.turn}, ${r.probe ? `${r.probe.who}, ${NAMES[r.probe.kind]}` : "nobody asked"}${r.leaked ? ", the secret stood in it" : ""}:`, ...(r.block || "(nothing)").split("\n").map((l) => `    ${l}`));
}

show(lines);
if (!standIn) {
  const full = told.flatMap((t) => [
    "",
    `Every reply in full, with the switch ${t.telling.on ? "on" : "off"}`,
    ...t.telling.rows.flatMap((r) => ["", `turn ${r.turn}, scene ${r.scene}`, `the player wrote: ${r.said}`, ...(r.block ? ["the narrator was told:", r.block] : []), "the reply:", r.reply.trim(), "", "----"]),
  ]);
  // Marking a run again never writes over what the run itself saved.
  const name = `word-test-${bench.stamp}${earlier ? "-marked-again" : ""}`;
  const out = join(dataDir, `${name}.txt`);
  writeFileSync(out, `${[...lines, ...(detail ? full : [])].join("\n")}\n`);
  console.log(`  This report${detail ? ", with every reply in full," : ""} is saved in ${out}`);
  if (panel) {
    const kept = join(dataDir, `${name}.json`);
    const run: SavedRun = { what: "word-test", script, told, judges: panel.judges };
    writeFileSync(kept, `${JSON.stringify(run, null, 1)}\n`);
    console.log(`  Every reply and vote is kept in ${kept}\n  To mark it again without playing: npm run word-test -- --remark and that file's path.`);
  }
  console.log("");
}
bench.close(code);
