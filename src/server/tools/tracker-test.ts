// The tracker's test, with the AI the tracker would use.
//
//   npm run tracker-test              plays a story whose 42 replies are written beforehand, has the
//                                     tracker read each one, and marks by code what it caught, what
//                                     it changed that the story did not, and whether the time, the
//                                     place and the people are right at the end of each scene
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//   ... -- --model NAME               has that model read, in place of the one the tracker would use
//   ... -- --effort low               how hard it thinks: default, low, medium, high, xhigh or max
//   ... -- path/to/story.json         plays that script in place of the one that ships
//
// No narrator writes anything: the replies are the script's own, so the only
// AI a real run asks is the tracker's, once for each reply. It is the AI the
// app would use: the tracker's own if it has one, otherwise the note-taker's.
//
// Nothing in the story that ships is hidden from whoever plays, so this
// prints what was missed in full, and a real run saves every reading beside
// its report. A real run plays in its own folder, data/tracker-test, with the
// connections copied from the app's settings as they stand, so Cerberus can
// stay open while it runs. Run from a second copy of the code, set
// CERBERUS_SETTINGS_FROM to the data folder of the copy the app runs from.

import "../quiet.ts";

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Effort } from "../../shared/types.ts";
import type { Count, TrackerAi, TrackerScript } from "./trackertest.ts";

const { ScriptStopped } = await import("./scripted.ts");
const { confirm, openBench, projectRoot, row, show } = await import("./toolkit.ts");
const { playTracker, scoreTracker } = await import("./trackertest.ts");

const argv = process.argv.slice(2);
const valued = new Set(["--model", "--effort"]);
const flags = new Map<string, string>();
let given: string | undefined;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (valued.has(a)) flags.set(a, argv[++i] ?? "");
  else if (a.startsWith("--")) flags.set(a, "yes");
  else given ??= a;
}
const standIn = flags.has("--stand-in");
const title = "The tracker test";

function stop(message: string): never {
  console.error(`\n  ${message}\n`);
  process.exit(2);
}

const file = given ? resolve(given) : join(projectRoot, "tests", "fixtures", "tracker-story.json");
if (!existsSync(file)) stop(`There is no file at ${file}`);
const script = JSON.parse(readFileSync(file, "utf8")) as TrackerScript;
const replies = script.scenes.reduce((n, s) => n + s.steps.length, 0);

const EFFORTS: Effort[] = ["default", "low", "medium", "high", "xhigh", "max"];
const effortGiven = flags.get("--effort");
if (effortGiven !== undefined && !EFFORTS.includes(effortGiven as Effort)) stop(`--effort takes one of: ${EFFORTS.join(", ")}.`);

const bench = openBench("tracker-test", { standIn, heads: false });
// The folder keeps a running total over every run made in it. This run's own cost is what was added to it.
const spentBefore = bench.app.getSetting<number>("cost.total", 0);
let ai: TrackerAi | undefined;
let readBy = "the scripted stand-in, handed the answer sheet as plain sentences";

if (!standIn) {
  // The AI the app would have read: the tracker's own, otherwise the note-taker's, otherwise the narrator's.
  const own = bench.app.getTracker();
  const notes = bench.app.getNoteTaker();
  const narrator = bench.app.getNarrator();
  const notesConnection = notes.connectionId ?? narrator.connectionId;
  const connectionId = own.connectionId ?? notesConnection;
  const connection = connectionId === null ? undefined : bench.app.getConnection(connectionId);
  if (!connection) stop("No AI is set up. Open Cerberus, add a connection in Settings, and run this again.");
  if (connection.kind === "standin") stop("The AI set up in Settings is the stand-in. For a dry run, use --stand-in.");
  const notesModel = notes.model.trim() || (notesConnection === narrator.connectionId ? narrator.model.trim() : "");
  const model = flags.get("--model")?.trim() || own.model.trim() || (connectionId === notesConnection ? notesModel : "");
  ai = { connectionId: connection.id, model, effort: (effortGiven as Effort | undefined) ?? own.effort };
  readBy = `${connection.name}, ${model || connection.default_model || "its default model"}, effort ${ai.effort}`;

  // Everything else is the stand-in's: the narrator, whose words are replaced, and the note-taker beside the tracker.
  process.env.CERBERUS_STANDIN_DELAY_MS = "0";
  const standin = bench.app.createConnection({ name: "Stand-in (tracker test)", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false });
  bench.app.setNarrator({ ...narrator, connectionId: standin.id, model: "" });
  bench.app.setNoteTaker({ ...notes, enabled: true, connectionId: standin.id, model: "" });
}

show([
  title,
  "",
  `The story:  ${replies} replies in ${script.scenes.length} scenes, every one written beforehand`,
  `Read by:    ${readBy}`,
  standIn ? "A dry run: it shows that the tool plays and marks rightly, and nothing about how well a model reads." : `It asks that AI ${replies} times, a short request each, and no other AI at all.`,
]);
if (!standIn && !(await confirm(new Set(flags.keys())))) bench.close(0);

let report;
try {
  report = await playTracker(bench, script, {
    standIn,
    ...(ai ? { ai } : {}),
    onStep: (done, total) => {
      if (done % 6 === 0 || done === total) console.log(`  ${done} of ${total} replies read`);
    },
  });
} catch (err) {
  if (err instanceof ScriptStopped) {
    show([`${title} stopped: ${err.message}`, err.detail].filter(Boolean));
    bench.close(2);
  }
  throw err;
}
const score = scoreTracker(report, script);

const value = (c: Count): string => {
  const informational = ("atLeast" in c.bar && c.bar.atLeast <= 0) || ("atMost" in c.bar && c.bar.atMost >= c.of);
  const bar = informational ? "" : "atLeast" in c.bar ? `   needs ${c.bar.atLeast}` : `   at most ${c.bar.atMost}`;
  const where = c.where.length > 0 && c.where.length <= 12 ? `   replies ${[...new Set(c.where)].join(", ")}` : "";
  return `${"atMost" in c.bar ? `${c.got}` : `${c.got} of ${c.of}`}${bar}${c.ok ? "" : "   NOT MET"}${"atMost" in c.bar || !c.ok ? where : ""}`;
};
const lines = [`${title}: ${score.passed ? "PASSED" : "NOT PASSED"}`, "", ...score.counts.map((c) => row(c.label, value(c)))];
if (score.misses.length > 0) lines.push("", "What went wrong, reply by reply", ...score.misses.map((m) => `  ${m}`));
if (score.thrownOut.length > 0) lines.push("", "What the app threw out of the tracker's reports", ...score.thrownOut.map((r) => `  ${String(r.times).padStart(3)}  ${r.reason}`));
if (score.wrote.length > 0) lines.push("", "The readings of those replies, as they were kept", ...score.wrote.slice(0, 120).map((w) => `  ${w}`));
if (!standIn) {
  lines.push("", `A reading took ${score.seconds.middle.toFixed(1)} s in the middle and ${score.seconds.slowest.toFixed(1)} s at the slowest. The run took ${bench.minutes()} minutes and cost $${(bench.app.getSetting<number>("cost.total", 0) - spentBefore).toFixed(2)}.`);
  const saved = join(bench.dataDir, `tracker-run-${bench.stamp}.json`);
  writeFileSync(saved, `${JSON.stringify({ readBy, score, report }, null, 1)}\n`);
  lines.push(`Every reading is saved in ${saved}`);
}
show(lines);
bench.close(score.passed ? 0 : 1);
