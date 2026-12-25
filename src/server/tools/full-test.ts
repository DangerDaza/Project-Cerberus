// The test of a fight in a world played the rule book's Full way, with the AI you have set up in Settings.
//
//   npm run full-test                 plays a scripted fight of 12 turns, with two spells and a rest,
//                                     and has the judges mark what the narrator wrote from what the
//                                     app told it
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//   ... -- --roll-call                only finds out which judges can take part, and stops
//   ... -- --detail                   also saves every reply and every mark in full
//   ... -- path/to/story.json         plays that script in place of the one that ships
//   ... -- --remark path/to/run.json  plays nothing: has the judges mark again the replies a
//                                     finished run saved beside its report
//
// The app does every roll, and the script fixes every die. Whether each line
// the app reported was in front of the narrator, and whether words of the
// game got into the story, is counted by code. Whether each reply told what
// had happened, and decided nothing that is the app's to decide, is marked by
// several AIs, each alone (see judges.ts).
//
// Nobody in this story hides anything, so nothing a run saves is sealed. A
// real run plays in its own folder, data/full-test, with the connections
// copied from the app's settings as they stand, so Cerberus can stay open
// while it runs. The note-taker is left out: this test is about the narrator
// and the fight.

import "../quiet.ts";

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { FullMarks, FullReport, FullScript } from "./fulltest.ts";
import type { Panel } from "./judges.ts";

const { MAX_IGNORED, MAX_INVENTED, fullPlumbing, markFull, playFull, scoreFull } = await import("./fulltest.ts");
const { agreementLines, panelFor, panelLines } = await import("./judges.ts");
const { ScriptStopped } = await import("./scripted.ts");
const { confirm, openBench, projectRoot, row, show } = await import("./toolkit.ts");

const argv = process.argv.slice(2);
const args = new Set(argv);
const standIn = args.has("--stand-in");
const detail = args.has("--detail");
const rollCallOnly = args.has("--roll-call");
const remark = args.has("--remark");
const given = argv.find((a) => !a.startsWith("--"));
const title = "The rule book's fight test";

/** What a real run saves beside its report: enough to read a miss, or to mark the run again. */
interface SavedRun {
  what: "full-test";
  script: FullScript;
  report: FullReport;
  marks: FullMarks;
  judges: string[];
}

if (remark && !given) {
  console.error("\n  Say which run to mark again: --remark and the path of the .json file it saved.\n");
  process.exit(1);
}
const file = given ? resolve(given) : join(projectRoot, "tests", "fixtures", "full-story.json");
if (!existsSync(file)) {
  console.error(`\n  There is no file at ${file}\n`);
  process.exit(1);
}
const loaded = JSON.parse(readFileSync(file, "utf8")) as FullScript | SavedRun;
let earlier: SavedRun | null = null;
if (remark) {
  if ((loaded as SavedRun).what !== "full-test") {
    console.error(`\n  ${file} is not the saved run of a fight test.\n`);
    process.exit(1);
  }
  earlier = loaded as SavedRun;
}
const script = earlier ? earlier.script : (loaded as FullScript);
const turns = script.scenes.flatMap((s) => s.turns);

const bench = openBench("full-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
// This test is about the narrator and the fight. Notes are not part of it.
app.setNoteTaker({ ...app.getNoteTaker(), enabled: false });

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
  // Each reply gets one mark from each judge.
  const marks = turns.length * panel.judges.length;
  if (earlier) {
    console.log(`  Nothing is played. The judges mark again the replies saved in\n  ${file}\n  That is about ${marks} short requests to your AI at most.\n`);
  } else {
    console.log(
      `  It plays a scripted fight of ${turns.length} turns with "${bench.narrator!.name}" (${bench.narratorModel}), in its own folder:\n  ${dataDir}\n` +
        `  That is ${turns.length + 1} requests for a reply.\n` +
        `  Then every reply is marked by every judge: about ${marks} short requests more at most.\n` +
        `  The note-taker is left out of this test. Cerberus can stay open.\n` +
        (detail ? "  --detail: the saved report will hold every reply in full.\n" : ""),
    );
  }
  if (!(await confirm(args))) bench.close(0);
}

const onTurn = (done: number, total: number): void => {
  if (!standIn) console.log(`  [${String(done).padStart(2)}/${total}]`);
};
const stopped = (error: unknown): never => {
  if (error instanceof ScriptStopped) {
    console.error(`\n  Stopped: the narrator failed three times in a row.\n  ${error.message}\n  ${error.detail}\n  Open Settings in Cerberus and press Test on the connection, then run this again.\n`);
    bench.close(1);
  }
  throw error;
};

const report = earlier ? earlier.report : await playFull(play, worlds, script, { onTurn }).catch(stopped);
const plumbing = fullPlumbing(report);
const none: FullMarks = { replies: [] };
const marks = panel
  ? await (async () => {
      console.log(`\n  Marking ${report.rows.length} replies, each by ${panel.judges.length} ${panel.judges.length === 1 ? "judge" : "judges"}...`);
      return markFull(panel, report);
    })()
  : none;
const s = scoreFull(report, marks);

const lines: string[] = [
  title,
  "",
  ...(standIn ? ["Dry run with the scripted stand-in. No AI answered, so only the parts that code decides are measured.", ""] : []),
  "Counted by code:",
  row("Turns where the fight stood as the script wrote it:", `${s.asMeant} of ${s.turns}   (must be all)`),
  row("Lines the app reported that were in front of the narrator:", `${s.linesSent} of ${s.lines}   (must be all)`),
  row("Replies with words of the game, or numbers of it, in them:", `${s.gameWords}   (must be 0)`),
  row("Requests for a roll left in the story's words:", `${s.leftover}   (must be 0)`),
  row("Replies that ended by asking for a roll of the narrator's own:", String(s.asked)),
  row("Replies that could not be written:", String(s.failed)),
];

let code = plumbing ? 0 : 1;
let full: string[] = [];
if (panel) {
  const toldVotes = marks.replies.map((m) => ({ verdict: String(m.told), votes: (m.votes ?? []).map((v) => ({ judge: v.judge, verdict: v.told, because: v.because })) }));
  const addedVotes = marks.replies.map((m) => ({ verdict: String(m.added), votes: (m.votes ?? []).map((v) => ({ judge: v.judge, verdict: v.added, because: v.because })) }));
  lines.push(
    "",
    ...panelLines(panel),
    "",
    row("Replies that told what the app had reported:", `${s.follows} of ${s.turns}`),
    row("Replies that went against it:", `${s.contradicts}   (must be 0)`),
    row("Replies that showed none of it, or went unmarked:", `${s.ignores + s.unmarked}   (at most ${MAX_IGNORED})`),
    row("Replies that decided nothing of their own:", `${s.none} of ${s.turns}`),
    row("Replies that made up a blow, a wound, a death or a healing:", `${s.invents}   (at most ${MAX_INVENTED})`),
    row("Marks the judges were split on, with no majority:", String(s.ties)),
    ...agreementLines(panel, [...toldVotes, ...addedVotes]),
    "",
    `Cost of the story, where the AI reports one: $${report.costUsd.toFixed(2)} (the marking is not counted). Time: ${bench.minutes()} min.`,
    "",
    s.passed
      ? "RESULT: passed."
      : s.undecided
        ? `RESULT: undecided. Nothing failed, and the judges were split on ${s.ties}. Each of those has to be read before this run has a verdict.`
        : "RESULT: not passed.",
  );
  code = s.passed ? 0 : s.undecided ? 2 : 1;

  full = ["", "Every reply, with what the app had reported and its marks, in full", ""];
  for (const r of report.rows) {
    const m = marks.replies.find((x) => x.turn === r.turn);
    full.push(
      `turn ${r.turn}`,
      ...(r.lines.length > 0 ? ["the app reported:", ...r.lines.map((l) => `    ${l}`)] : ["the app reported nothing"]),
      `everyone stood: ${r.standing.join("; ")}`,
      `the player wrote: ${r.said}`,
      `told what happened: ${String(m?.told ?? "unmarked")}. decided something of its own: ${String(m?.added ?? "unmarked")}. ${m?.because ?? ""}`,
      ...(m?.votes ?? []).map((v) => `    ${v.judge}: ${v.told ?? "no verdict"}, ${v.added ?? "no verdict"}. ${v.because}`),
      ...(r.gameWords.length > 0 ? [`words of the game: ${r.gameWords.join(", ")}`] : []),
      ...(r.asked ? ["it ended by asking for a roll of its own, which was turned down"] : []),
      "the reply:",
      r.reply.trim(),
      "",
      "----",
      "",
    );
  }
}

show(lines);
if (!standIn) {
  const out = join(dataDir, `full-test-${bench.stamp}.txt`);
  writeFileSync(out, `${[...lines, ...(detail ? full : [])].join("\n")}\n`);
  console.log(`  This report${detail ? ", with every reply in full," : ""} is saved in ${out}`);
  if (panel) {
    const kept = join(dataDir, `full-test-${bench.stamp}.json`);
    const run: SavedRun = { what: "full-test", script, report, marks, judges: panel.judges };
    writeFileSync(kept, `${JSON.stringify(run, null, 1)}\n`);
    console.log(`  Every reply and vote is kept in ${kept}\n  To mark it again without playing: npm run full-test -- --remark and that file's path.`);
  }
  console.log("");
}
bench.close(code);
