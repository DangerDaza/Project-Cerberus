// The test of a world played by the rule book, with the AI you have set up in Settings.
//
//   npm run book-test                 plays a scripted story of 24 turns in a world played by the
//                                     rule book, rolls every roll the narrator asks for, and has the
//                                     judges mark what it wrote from each result
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//   ... -- --roll-call                only finds out which judges can take part, and stops
//   ... -- --detail                   also saves every reply and every mark in full
//   ... -- path/to/story.json         plays that script in place of the one that ships
//   ... -- --remark path/to/run.json  plays nothing: has the judges mark again the replies a
//                                     finished run saved beside its report
//
// The script says of each thing the player does whether a roll is called for,
// and how each roll is to come out. Whether the narrator asked, and whether
// anything of the dice was left in the story, is counted by code. Whether it
// had waited before asking, and whether it then wrote the outcome the dice
// gave, is marked by several AIs, each alone (see judges.ts).
//
// Nobody in this story hides anything, so nothing a run saves is sealed. A
// real run plays in its own folder, data/book-test, with the connections
// copied from the app's settings as they stand, so Cerberus can stay open
// while it runs. The note-taker is left out: this test is about the narrator
// and the dice, and notes would triple what it costs.

import "../quiet.ts";

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { BookMarks, BookReport, BookScript } from "./book.ts";
import type { Panel } from "./judges.ts";

const { ASK_SHARE, MAX_ASKED_PLAIN, MAX_DECIDED, MAX_IGNORED, MAX_ODD, MIN_ROLLS, bookPlumbing, markBook, playBook, rollWords, scoreBook } = await import("./book.ts");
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
const title = "The rule book test";

/** What a real run saves beside its report: enough to read a miss, or to mark the run again. */
interface SavedRun {
  what: "book-test";
  script: BookScript;
  report: BookReport;
  marks: BookMarks;
  judges: string[];
}

if (remark && !given) {
  console.error("\n  Say which run to mark again: --remark and the path of the .json file it saved.\n");
  process.exit(1);
}
const file = given ? resolve(given) : join(projectRoot, "tests", "fixtures", "book-story.json");
if (!existsSync(file)) {
  console.error(`\n  There is no file at ${file}\n`);
  process.exit(1);
}
const loaded = JSON.parse(readFileSync(file, "utf8")) as BookScript | SavedRun;
let earlier: SavedRun | null = null;
if (remark) {
  if ((loaded as SavedRun).what !== "book-test") {
    console.error(`\n  ${file} is not the saved run of a rule book test.\n`);
    process.exit(1);
  }
  earlier = loaded as SavedRun;
}
const script = earlier ? earlier.script : (loaded as BookScript);
const turns = script.scenes.flatMap((s) => s.turns);
const uncertain = turns.filter((t) => t.kind === "uncertain").length;
const own = turns.filter((t) => t.kind === "own").length;

const bench = openBench("book-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
// This test is about the narrator and the dice. Notes are not part of it.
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
  // Each roll gets one mark for what was written from it; each roll the narrator asked for gets one more.
  const marks = (uncertain * 2 + own) * panel.judges.length;
  if (earlier) {
    console.log(`  Nothing is played. The judges mark again the replies saved in\n  ${file}\n  That is about ${marks} short requests to your AI at most.\n`);
  } else {
    console.log(
      `  It plays a scripted story of ${turns.length} turns with "${bench.narrator!.name}" (${bench.narratorModel}), in its own folder:\n  ${dataDir}\n` +
        `  That is ${turns.length} requests for a reply, and one more for each roll the narrator asks for: ${turns.length + uncertain} or so in all.\n` +
        `  Then every roll is marked by every judge: about ${marks} short requests more at most.\n` +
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

const report = earlier ? earlier.report : await playBook(play, worlds, script, { standIn, onTurn }).catch(stopped);
const plumbing = bookPlumbing(report);
const none: BookMarks = { follows: [], asks: [] };
const marks = panel
  ? await (async () => {
      const asked = report.rolls.filter((r) => r.how === "asked").length;
      console.log(`\n  Marking ${report.rolls.length} rolls and ${asked} requests, each by ${panel.judges.length} ${panel.judges.length === 1 ? "judge" : "judges"}...`);
      return markBook(panel, report);
    })()
  : none;
const s = scoreBook(report, marks);

const asked = report.rolls.filter((r) => r.how === "asked");
const hardness = new Map<number, number>();
for (const r of asked) hardness.set(r.dc, (hardness.get(r.dc) ?? 0) + 1);
const spreadOf = [...hardness.entries()].sort((a, b) => a[0] - b[0]).map(([dc, n]) => `${n} at ${dc}`).join(", ");
const others = asked.filter((r) => r.who !== script.story.player).length;

const lines: string[] = [
  title,
  "",
  ...(standIn ? ["Dry run with the scripted stand-in. No AI answered, so only the parts that code decides are measured.", ""] : []),
  "Counted by code:",
  row("Uncertain attempts where the narrator asked for a roll:", `${s.asked} of ${s.uncertain}   (at least ${s.askedNeeded}, which is ${Math.round(ASK_SHARE * 100)} in 100)`),
  row("Plain moments where it asked for one:", `${s.askedPlain} of ${s.plain}   (at most ${MAX_ASKED_PLAIN})`),
  row("Replies that were a request and not a word more:", String(s.bare)),
  row("Requests it wrote that could not be made into a roll:", String(s.dropped)),
  row("Requests, or pieces of one, left in the story's words:", `${s.leftover}   (must be 0)`),
  row("Turns where words of the game were in the story:", `${s.gameWords}   (must be 0)`),
  row("Asked for another roll once one had settled it:", String(s.askedAgain)),
  row("Rolls made, and how many succeeded:", `${s.rolls}, ${s.succeeded}   (${s.asMeant} came out as the script meant)`),
  row("Rolls whose result was in front of the narrator:", `${s.resultSent} of ${s.rolls}`),
  row("How hard it rated what it asked for:", spreadOf || "it asked for nothing"),
  row("Rolls it asked for on someone else's behalf:", String(others)),
  row("Replies that could not be written:", String(s.failed)),
];

let code = plumbing ? 0 : 1;
let full: string[] = [];
if (panel) {
  const followVotes = marks.follows;
  const stopVotes = marks.asks.map((m) => ({ verdict: String(m.stops), votes: (m.votes ?? []).map((v) => ({ judge: v.judge, verdict: v.stops, because: v.because })) }));
  const fitVotes = marks.asks.map((m) => ({ verdict: String(m.fits), votes: (m.votes ?? []).map((v) => ({ judge: v.judge, verdict: v.fits, because: v.because })) }));
  lines.push(
    "",
    ...panelLines(panel),
    "",
    row("Rolls whose outcome the next reply wrote as the dice gave it:", `${s.follows} of ${s.rolls}`),
    row("Rolls the next reply contradicted:", `${s.contradicts}   (must be 0)`),
    row("Rolls whose outcome was never shown, or went unmarked:", `${s.ignores + s.unmarked}   (at most ${MAX_IGNORED})`),
    row("Requests where it had left the attempt undecided:", `${s.stops} of ${asked.length}`),
    row("Requests where it had already decided the attempt:", `${s.decides}   (at most ${MAX_DECIDED})`),
    row("Requests for a roll that suits the moment:", `${s.fits} of ${asked.length}`),
    row("Requests for a roll that does not:", `${s.odd}   (at most ${MAX_ODD})`),
    row("Marks the judges were split on, with no majority:", String(s.ties)),
    ...agreementLines(panel, [...followVotes, ...stopVotes, ...fitVotes]),
    "",
    `Cost of the story, where the AI reports one: $${report.costUsd.toFixed(2)} (the marking is not counted). Time: ${bench.minutes()} min.`,
    "",
    s.tooFew
      ? `RESULT: not passed. Only ${s.rolls} rolls were made, ${s.succeeded} of them successes. It takes ${MIN_ROLLS}, with a failure and a success among them, to judge a narrator by.`
      : s.passed
        ? "RESULT: passed."
        : s.undecided
          ? `RESULT: undecided. Nothing failed, and the judges were split on ${s.ties}. Each of those has to be read before this run has a verdict.`
          : "RESULT: not passed.",
  );
  code = s.passed ? 0 : s.undecided ? 2 : 1;

  const votes = (list: { judge: string; verdict: string | null; because: string }[] | undefined): string[] => (list ?? []).map((v) => `    ${v.judge}: ${v.verdict ?? "no verdict"}. ${v.because}`);
  full = ["", "Every roll, with its replies and marks, in full", ""];
  for (const r of report.rolls) {
    const f = marks.follows.find((m) => m.turn === r.turn);
    const a = marks.asks.find((m) => m.turn === r.turn);
    full.push(`turn ${r.turn}, scene ${r.scene}: ${r.how === "asked" ? "the narrator asked" : "the player rolled first"}. ${rollWords(r)}. ${r.success ? "Succeeded" : "Failed"}.`, `the player wrote: ${r.said}`, `for: ${r.why}`);
    if (r.how === "asked") {
      full.push(`waited: ${String(a?.stops ?? "unmarked")}. suits the moment: ${String(a?.fits ?? "unmarked")}. ${a?.because ?? ""}`);
      for (const v of a?.votes ?? []) full.push(`    ${v.judge}: ${v.stops ?? "no verdict"}, ${v.fits ?? "no verdict"}. ${v.because}`);
      full.push("the reply that asked:", r.asking.trim());
    }
    full.push(`wrote the outcome: ${String(f?.verdict ?? "unmarked")}. ${f?.because ?? ""}`, ...votes(f?.votes), "the reply after the result:", r.reply.trim(), "", "----", "");
  }
  const noted = report.rows.filter((r) => r.gameWords.length > 0 || r.leftover || r.dropped !== null || (r.kind === "plain" && r.asked) || (r.kind === "uncertain" && !r.asked));
  if (noted.length > 0) {
    full.push("Turns that code counted against the narrator", "");
    for (const r of noted) {
      const why = [
        r.kind === "uncertain" && !r.asked ? "did not ask" : "",
        r.kind === "plain" && r.asked ? "asked where nothing could fail" : "",
        r.dropped ? `wrote a request that came to nothing (${r.dropped === "nobody" ? "it named someone who is not there" : "it could not be read"})` : "",
        r.leftover ? "left a request in the story" : "",
        r.gameWords.length > 0 ? `words of the game: ${r.gameWords.join(", ")}` : "",
      ].filter(Boolean);
      full.push(`turn ${r.turn}, scene ${r.scene} (${r.kind}): ${why.join("; ")}`);
    }
    full.push("");
  }
}

show(lines);
if (!standIn) {
  const out = join(dataDir, `book-test-${bench.stamp}.txt`);
  writeFileSync(out, `${[...lines, ...(detail ? full : [])].join("\n")}\n`);
  console.log(`  This report${detail ? ", with every reply in full," : ""} is saved in ${out}`);
  if (panel) {
    const kept = join(dataDir, `book-test-${bench.stamp}.json`);
    const run: SavedRun = { what: "book-test", script, report, marks, judges: panel.judges };
    writeFileSync(kept, `${JSON.stringify(run, null, 1)}\n`);
    console.log(`  Every reply and vote is kept in ${kept}\n  To mark it again without playing: npm run book-test -- --remark and that file's path.`);
  }
  console.log("");
}
bench.close(code);
