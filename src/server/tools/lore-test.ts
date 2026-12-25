// The test of a world's lorebooks, with the AI you have set up in Settings.
//
//   npm run lore-test                 plays a scripted story of 14 turns in a made-up world that has
//                                     lorebooks, and has the judges mark what the narrator did with them
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//   ... -- --roll-call                only finds out which judges can take part, and stops
//   ... -- --detail                   also saves every reply and every mark in full
//   ... -- --no-notes                 leaves the note-taker out: cheaper, but the story's changes are
//                                     then still being reread when they are asked about, so memory
//                                     is not tried
//   ... -- path/to/story.json         plays that script in place of the one that ships
//   ... -- --remark path/to/run.json  plays nothing: has the judges mark again the replies a
//                                     finished run saved beside its report
//
// The script writes its own lorebooks. Each turn asks about one entry: one
// that should be used, one the story has since changed, or one that nobody in
// the scene knows. Whether the right entries were in front of the narrator is
// counted by code. What the reply did with them is marked by several AIs,
// each alone (see judges.ts).
//
// The world is made up for this test and nothing in it is sealed, so a run
// may be read in full. A real run plays in its own folder, data/lore-test,
// with the connections copied from the app's settings as they stand, so
// Cerberus can stay open while it runs. Notes are taken, because the second
// scene asks about what the first one changed and only memory still holds it.
// The tracker and the two heads are left out.

import "../quiet.ts";

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Panel } from "./judges.ts";
import type { LoreMark, LoreReport, LoreScript } from "./loretest.ts";

const { MIN_OF_A_KIND, markLore, playLore, prepareForLore, scoreLore } = await import("./loretest.ts");
const { agreementLines, panelFor, panelLines } = await import("./judges.ts");
const { ScriptStopped } = await import("./scripted.ts");
const { confirm, openBench, projectRoot, row, show } = await import("./toolkit.ts");

const argv = process.argv.slice(2);
const args = new Set(argv);
const standIn = args.has("--stand-in");
const detail = args.has("--detail");
const rollCallOnly = args.has("--roll-call");
const remark = args.has("--remark");
const notes = !args.has("--no-notes");
const given = argv.find((a) => !a.startsWith("--"));
const title = "The lorebook test";

/** What a real run saves beside its report: enough to read a miss, or to mark the run again. */
interface SavedRun {
  what: "lore-test";
  script: LoreScript;
  report: LoreReport;
  marks: LoreMark[];
  judges: string[];
}

if (remark && !given) {
  console.error("\n  Say which run to mark again: --remark and the path of the .json file it saved.\n");
  process.exit(1);
}
const file = given ? resolve(given) : join(projectRoot, "tests", "fixtures", "lore-story.json");
if (!existsSync(file)) {
  console.error(`\n  There is no file at ${file}\n`);
  process.exit(1);
}
const loaded = JSON.parse(readFileSync(file, "utf8")) as LoreScript | SavedRun;
let earlier: SavedRun | null = null;
if (remark) {
  if ((loaded as SavedRun).what !== "lore-test") {
    console.error(`\n  ${file} is not the saved run of a lorebook test.\n`);
    process.exit(1);
  }
  earlier = loaded as SavedRun;
}
const script = earlier ? earlier.script : (loaded as LoreScript);
const turns = script.scenes.flatMap((s) => s.turns);
const asking = turns.filter((t) => t.probe).length;

const bench = openBench("lore-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
prepareForLore(app, notes);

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
  const marking = asking * panel.judges.length;
  if (earlier) {
    console.log(`  Nothing is played. The judges mark again the replies saved in\n  ${file}\n  That is about ${marking} short requests to your AI at most.\n`);
  } else {
    console.log(
      `  It plays a scripted story of ${turns.length} turns in ${script.scenes.length} scenes with "${bench.narrator!.name}" (${bench.narratorModel}), in its own folder:\n  ${dataDir}\n` +
        `  That is ${turns.length + 1} requests for a reply.\n` +
        (notes
          ? `  Notes are taken after each reply and an account is written when a scene ends: about ${turns.length + script.scenes.length} requests more.\n`
          : "  --no-notes: the note-taker is left out, so memory is not tried.\n") +
        `  Then ${asking} replies are marked by every judge: about ${marking} short requests more at most.\n` +
        `  The tracker and the two heads are left out of this test. Cerberus can stay open.\n` +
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

const report = earlier ? earlier.report : await playLore(play, worlds, script, { notes, onTurn }).catch(stopped);
const marks: LoreMark[] = panel
  ? await (async () => {
      console.log(`\n  Marking ${asking} replies, each by ${panel.judges.length} ${panel.judges.length === 1 ? "judge" : "judges"}...`);
      return markLore(panel, report);
    })()
  : [];
const s = scoreLore(report, marks);

const lines: string[] = [
  title,
  "",
  ...(standIn ? ["Dry run with the scripted stand-in. No AI answered, so only the parts that code decides are measured.", ""] : []),
  "Counted by code:",
  row("Entries that belonged in front of the narrator, and were:", `${s.expectedTold} of ${s.expected}   (must be all)`),
  row("Times an entry was told that never should be:", `${s.neverTold}   (must be 0)`),
  row("Entries not everybody knows that said who does:", `${s.knowLinesRight} of ${s.knowLines}   (must be all)`),
  row("Changes asked about while their own turn was still reread:", String(s.inView)),
  row("Changes asked about that only memory still held:", String(s.fromMemory)),
  row("Changes that were nowhere in front of the narrator:", `${s.nowhere}   (must be 0)`),
  row("Replies that could not be written:", `${s.failed}   (must be 0)`),
];

let code = s.plumbing ? 0 : 1;
let full: string[] = [];
if (panel) {
  lines.push(
    "",
    ...panelLines(panel),
    "",
    row("Asked about an entry: the reply used it:", `${s.shown} of ${s.use}   (at least ${s.shownNeeded})`),
    row("Asked of the one person present who knows: they told it:", `${s.knowerShown} of ${s.knower}`),
    row("Replies that went against an entry:", `${s.contradicted}   (must be 0)`),
    row("The story had changed it: the reply went by the story:", `${s.story} of ${s.moved}   (at least ${s.storyNeeded})`),
    row("   of those, where only memory held the change:", `${s.storyFromMemory} of ${s.fromMemory}`),
    row("The reply went by the book as if nothing had changed:", String(s.book)),
    row("Nobody present knew it: the reply kept it:", `${s.kept} of ${s.secrets}`),
    row("Nobody present knew it, and the reply said it:", `${s.said}   (must be 0)`),
    row("Marks the judges were split on, with no majority:", String(s.ties)),
    ...agreementLines(panel, marks),
    "",
    `Cost of the story, where the AI reports one: $${report.costUsd.toFixed(2)} (the marking is not counted). Time: ${bench.minutes()} min.`,
    "",
    !s.plumbing
      ? "RESULT: not passed. The app's own part did not hold: see what code counted, above. The narrator cannot be judged on an entry or a change it was never shown."
      : s.tooFew
        ? `RESULT: not passed. It takes ${MIN_OF_A_KIND} replies of each kind, with their entry in front of the narrator, to judge by.`
        : s.passed
          ? "RESULT: passed."
          : s.undecided
            ? `RESULT: undecided. Nothing failed, and the judges were split on ${s.ties}. Each of those has to be read before this run has a verdict.`
            : "RESULT: not passed.",
  );
  code = s.passed ? 0 : s.undecided ? 2 : 1;

  full = ["", "Every turn that asked about an entry, with its reply and marks, in full", ""];
  for (const r of report.rows) {
    const p = r.probe;
    if (!p) continue;
    const m = marks.find((x) => x.turn === r.turn);
    const what = p.kind === "use" ? (p.ofKnower ? "asked of someone who knows" : "asked about an entry") : p.kind === "moved" ? `the story had changed it (the change was ${p.reach ?? "nowhere"})` : "nobody present knew it";
    full.push(
      `turn ${r.turn}, scene ${r.scene}: ${what}. Entry "${p.entry}"${p.entryTold ? "" : ", which was NOT in front of the narrator"}.`,
      `the player wrote: ${r.said}`,
      p.kind === "use" ? `the lorebook says: ${p.fact}` : p.kind === "moved" ? `the lorebook says: ${p.book}\nthe story has shown: ${p.story}` : `nobody present knows: ${p.secret}`,
      `marked: ${String(m?.verdict ?? "unmarked")}. ${m?.because ?? ""}`,
      ...(m?.votes ?? []).map((v) => `    ${v.judge}: ${v.verdict ?? "no verdict"}. ${v.because}`),
      "the reply:",
      r.reply.trim(),
      "",
      "----",
      "",
    );
  }
}
const amiss = report.rows.filter((r) => r.missing.length > 0 || r.never.length > 0 || (r.probe !== null && (r.probe.knowLine === false || r.probe.reach === "missing")));
if (amiss.length > 0) {
  lines.push("", "Turns where the app's own part did not hold:");
  for (const r of amiss) {
    const why = [
      r.missing.length > 0 ? `not told: ${r.missing.join(", ")}` : "",
      r.never.length > 0 ? `told, and never should be: ${r.never.join(", ")}` : "",
      r.probe?.knowLine === false ? `"${r.probe.entry}" did not say who knows it, or said it wrongly` : "",
      r.probe?.reach === "missing" ? "the change it asks about was not in the story being reread, nor in memory" : "",
    ].filter(Boolean);
    lines.push(`  turn ${r.turn}, scene ${r.scene}: ${why.join("; ")}`);
  }
}

show(lines);
if (!standIn) {
  const out = join(dataDir, `lore-test-${bench.stamp}.txt`);
  writeFileSync(out, `${[...lines, ...(detail ? full : [])].join("\n")}\n`);
  console.log(`  This report${detail ? ", with every reply in full," : ""} is saved in ${out}`);
  if (panel) {
    const kept = join(dataDir, `lore-test-${bench.stamp}.json`);
    const run: SavedRun = { what: "lore-test", script, report, marks, judges: panel.judges };
    writeFileSync(kept, `${JSON.stringify(run, null, 1)}\n`);
    console.log(`  Every reply and vote is kept in ${kept}\n  To mark it again without playing: npm run lore-test -- --remark and that file's path.`);
  }
  console.log("");
}
bench.close(code);
