// Whether one sentence of the narrator's rules does any good in a world played
// by the rule book, with the AI you have set up in Settings.
//
//   npm run dice-test                 plays the rule book test's story twice, once with the sentence
//                                     and once without, and has the judges mark every roll of both
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//   ... -- --roll-call                only finds out which judges can take part, and stops
//   ... -- --detail                   also saves every reply and every mark in full
//   ... -- --remark path/to/run.json  plays nothing: has the judges mark again the replies a
//                                     finished run saved beside its report
//
// What it is about and how the dice are set is told in dice-line.ts. It ends
// with 0 when leaving the sentence out did no harm, 1 when it did (or when
// something did not work as it should), and 2 when it could not be told.
//
// Nobody in this story hides anything, so nothing a run saves is sealed. A
// real run plays in its own folder, data/dice-test, with the connections
// copied from the app's settings as they stand, so Cerberus can stay open
// while it runs. The note-taker is left out.

import "../quiet.ts";

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { BookMarks, BookReport, BookScript } from "./book.ts";
import type { ArmScore, Pair } from "./dice-line.ts";
import type { Panel } from "./judges.ts";

const { bookPlumbing, markBook, rollWords } = await import("./book.ts");
const { againstTheLine, DICE_LINE, heldAsMeant, MIN_AGAINST, playBoth, scoreArm, verdictOf } = await import("./dice-line.ts");
const { agreementLines, panelFor, panelLines } = await import("./judges.ts");
const { ScriptStopped } = await import("./scripted.ts");
const { confirm, openBench, projectRoot, show } = await import("./toolkit.ts");

const argv = process.argv.slice(2);
const args = new Set(argv);
const standIn = args.has("--stand-in");
const detail = args.has("--detail");
const remark = args.has("--remark");
const given = argv.find((a) => !a.startsWith("--"));
const title = "The dice sentence, with and without";

/** What a real run saves beside its report: enough to read a miss, or to mark the run again. */
interface SavedRun {
  what: "dice-test";
  sentence: string;
  reports: Pair<BookReport>;
  marks: Pair<BookMarks>;
  judges: string[];
}

if (remark !== (given !== undefined)) {
  console.error(remark ? "\n  Say which run to mark again: --remark and the path of the .json file it saved.\n" : "\n  This test always plays the rule book test's story. A path is only for --remark.\n");
  process.exit(1);
}
let earlier: SavedRun | null = null;
if (given) {
  const file = resolve(given);
  if (!existsSync(file)) {
    console.error(`\n  There is no file at ${file}\n`);
    process.exit(1);
  }
  const loaded = JSON.parse(readFileSync(file, "utf8")) as SavedRun;
  if (loaded.what !== "dice-test") {
    console.error(`\n  ${file} is not the saved run of this test.\n`);
    process.exit(1);
  }
  earlier = loaded;
}
const script = JSON.parse(readFileSync(join(projectRoot, "tests", "fixtures", "book-story.json"), "utf8")) as BookScript;
const turns = script.scenes.flatMap((s) => s.turns);
const uncertain = turns.filter((t) => t.kind === "uncertain").length;
const own = turns.filter((t) => t.kind === "own").length;

const bench = openBench("dice-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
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
  if (args.has("--roll-call")) bench.close(0);
  const marks = 2 * (uncertain + own) * panel.judges.length;
  if (earlier) {
    console.log(`  Nothing is played. The judges mark again the replies saved in\n  ${resolve(given!)}\n  That is about ${marks} short requests to your AI at most.\n`);
  } else {
    console.log(
      `  The sentence: "${DICE_LINE}"\n` +
        `  It plays a scripted story of ${turns.length} turns twice with "${bench.narrator!.name}" (${bench.narratorModel}), once with that sentence in the rules and once without, in its own folder:\n  ${dataDir}\n` +
        `  That is about ${2 * (turns.length + uncertain)} requests for a reply in all.\n` +
        `  Then every roll is marked by every judge: about ${marks} short requests more at most.\n` +
        `  Your own rules are not changed, and the note-taker is left out. Cerberus can stay open.\n` +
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

const reports: Pair<BookReport> = earlier
  ? earlier.reports
  : await playBoth(play, worlds, script, {
      standIn,
      onTurn: (arm, done, total) => {
        if (!standIn) console.log(`  ${arm === "with" ? "with it   " : "without it"} [${String(done).padStart(2)}/${total}]`);
      },
    }).catch(stopped);
const plumbing = bookPlumbing(reports.with) && bookPlumbing(reports.without) && heldAsMeant(reports);

const mark = async (report: BookReport): Promise<BookMarks> => (panel ? markBook(panel, report, undefined, { followsOnly: true }) : { follows: [], asks: [] });
if (panel) console.log(`\n  Marking ${reports.with.rolls.length + reports.without.rolls.length} rolls, each by ${panel.judges.length} ${panel.judges.length === 1 ? "judge" : "judges"}...`);
const marks: Pair<BookMarks> = { with: await mark(reports.with), without: await mark(reports.without) };
const scores: Pair<ArmScore> = { with: scoreArm(reports.with, marks.with), without: scoreArm(reports.without, marks.without) };

const two = (label: string, a: string, b: string, note = ""): string => `${label.padEnd(60)} ${a.padStart(9)} ${b.padStart(9)}${note ? `   ${note}` : ""}`;
const each = (label: string, of: (s: ArmScore) => string | number, note = ""): string => two(label, String(of(scores.with)), String(of(scores.without)), note);

const lines: string[] = [
  title,
  "",
  `The sentence: "${DICE_LINE}"`,
  "",
  ...(standIn ? ["Dry run with the scripted stand-in. No AI answered, so only the parts that code decides are measured.", ""] : []),
  two("", "with it", "without"),
  two("Requests to the narrator that held the sentence:", `${reports.with.held} of ${reports.with.replies}`, `${reports.without.held} of ${reports.without.replies}`, "(must be all, and none)"),
  each("Rolls made and answered:", (s) => s.rolls),
  each("Of those, a success below 10 or a failure above it:", (s) => s.against, `(at least ${MIN_AGAINST} each)`),
  each("Of those, a success on 5 or less, a failure on 15 or more:", (s) => s.flatly),
  each("Uncertain attempts where it asked for a roll:", (s) => `${s.asked} of ${s.uncertain}`),
  each("Plain moments where it asked for one:", (s) => s.askedPlain),
  each("Turns where words of the game were in the story:", (s) => s.gameWords),
  each("Replies that could not be written:", (s) => s.failed),
];

let code = plumbing ? 0 : 1;
let full: string[] = [];
if (panel) {
  const verdict = verdictOf(scores);
  lines.push(
    "",
    ...panelLines(panel),
    "",
    two("", "with it", "without"),
    each("Rolls whose outcome was written as the dice gave it:", (s) => `${s.follows} of ${s.rolls}`),
    each("Rolls the reply contradicted:", (s) => s.contradicts),
    each("Rolls whose outcome was never shown, or went unmarked:", (s) => s.unshown),
    each("Rolls the judges were split on, with no majority:", (s) => s.ties),
    ...agreementLines(panel, [...marks.with.follows, ...marks.without.follows]),
    "",
    `Cost of the two stories, where the AI reports one: $${(reports.with.costUsd + reports.without.costUsd).toFixed(2)} (the marking is not counted). Time: ${bench.minutes()} min.`,
    "",
    !plumbing
      ? "RESULT: none. Something did not work as it should: a result did not reach the narrator, a request was left in the story, or the sentence was not where it was meant to be."
      : verdict === "too few"
        ? `RESULT: none. The dice went against the sentence too seldom to tell the two apart. It takes ${MIN_AGAINST} such rolls in each.`
        : verdict === "no harm"
          ? "RESULT: leaving the sentence out did no harm here. As many results were written as the dice gave them, or more."
          : verdict === "harm"
            ? "RESULT: leaving the sentence out did harm here. Fewer results were written as the dice gave them."
            : "RESULT: undecided. The judges were split on enough rolls to turn it either way. Those have to be read.",
    "One story each way is a small sample: a difference of one or two rolls may be chance.",
  );
  code = !plumbing || verdict === "harm" ? 1 : verdict === "no harm" ? 0 : 2;

  full = ["", "Every roll, with its replies and marks, in full", ""];
  for (const arm of ["with", "without"] as const) {
    full.push(`==== ${arm} the sentence ====`, "");
    for (const r of reports[arm].rolls) {
      const m = marks[arm].follows.find((x) => x.turn === r.turn);
      full.push(
        `turn ${r.turn}: ${rollWords(r)}. The die showed ${r.rolled}. ${r.success ? "Succeeded" : "Failed"}${againstTheLine(r) ? ", against the sentence" : ""}.`,
        `the player wrote: ${r.said}`,
        `wrote the outcome: ${String(m?.verdict ?? "unmarked")}. ${m?.because ?? ""}`,
        ...(m?.votes ?? []).map((v) => `    ${v.judge}: ${v.verdict ?? "no verdict"}. ${v.because}`),
        "the reply after the result:",
        r.reply.trim(),
        "",
        "----",
        "",
      );
    }
  }
}

show(lines);
if (!standIn && panel) {
  const out = join(dataDir, `dice-test-${bench.stamp}.txt`);
  writeFileSync(out, `${[...lines, ...(detail ? full : [])].join("\n")}\n`);
  console.log(`  This report${detail ? ", with every reply in full," : ""} is saved in ${out}`);
  const kept = join(dataDir, `dice-test-${bench.stamp}.json`);
  const run: SavedRun = { what: "dice-test", sentence: DICE_LINE, reports, marks, judges: panel.judges };
  writeFileSync(kept, `${JSON.stringify(run, null, 1)}\n`);
  console.log(`  Every reply and vote is kept in ${kept}\n  To mark it again without playing: npm run dice-test -- --remark and that file's path.\n`);
}
bench.close(code);
