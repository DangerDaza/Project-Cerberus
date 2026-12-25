// The tracker, read against a story the narrator writes as it goes.
//
//   npm run tracker-live              plays 24 turns in the tracker test's own world with the real
//                                     narrator, has the tracker read every reply as it does in play,
//                                     and has the judges mark each reading: what it wrote down that
//                                     the passage does not show, and which plain changes it missed
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//   ... -- --turns 12                 only the first so many turns
//   ... -- --model NAME               has that model read, in place of the one the tracker would use
//   ... -- --effort low               how hard the reader thinks: default, low, medium, high, xhigh or max
//
// The other tracker test (npm run tracker-test) knows what every reply
// changed, because its replies are written beforehand, and is marked by code.
// This one is its other half: a narrator's own prose, which nobody has read
// before the tracker does, marked by the judges.
//
// Nothing in that world is hidden from whoever plays, so this prints what
// went wrong in full, and a real run saves the whole story and every reading
// beside its report. A real run plays in its own folder, data/tracker-live,
// with the connections copied from the app's settings as they stand, so
// Cerberus can stay open while it runs. Run from a second copy of the code,
// set CERBERUS_SETTINGS_FROM to the data folder of the copy the app runs from.

import "../quiet.ts";

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Effort } from "../../shared/types.ts";
import type { Panel } from "./judges.ts";
import type { LiveMark, LiveScript } from "./trackerlive.ts";
import type { Count, TrackerAi, TrackerScript } from "./trackertest.ts";

const { ScriptStopped } = await import("./scripted.ts");
const { confirm, openBench, projectRoot, row, show } = await import("./toolkit.ts");
const { judgeLive, playLive, scoreLive } = await import("./trackerlive.ts");
const { panelFor, panelLines } = await import("./judges.ts");

const argv = process.argv.slice(2);
const valued = new Set(["--model", "--effort", "--turns"]);
const flags = new Map<string, string>();
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (valued.has(a)) flags.set(a, argv[++i] ?? "");
  else if (a.startsWith("--")) flags.set(a, "yes");
}
const standIn = flags.has("--stand-in");
const title = "The tracker in a story the narrator writes";

function stop(message: string): never {
  console.error(`\n  ${message}\n`);
  process.exit(2);
}

const fixture = (name: string): string => {
  const file = join(projectRoot, "tests", "fixtures", name);
  if (!existsSync(file)) stop(`There is no file at ${file}`);
  return readFileSync(file, "utf8");
};
const script = JSON.parse(fixture("tracker-story.json")) as TrackerScript;
const live = JSON.parse(fixture("tracker-live.json")) as LiveScript;

const EFFORTS: Effort[] = ["default", "low", "medium", "high", "xhigh", "max"];
const effortGiven = flags.get("--effort");
if (effortGiven !== undefined && !EFFORTS.includes(effortGiven as Effort)) stop(`--effort takes one of: ${EFFORTS.join(", ")}.`);
const turnsGiven = flags.get("--turns");
const turns = turnsGiven === undefined ? live.lines.length : Number(turnsGiven);
if (!Number.isInteger(turns) || turns < 1 || turns > live.lines.length) stop(`--turns takes a whole number from 1 to ${live.lines.length}.`);

const bench = openBench("tracker-live", { standIn, heads: false });
// The folder keeps a running total over every run made in it. This run's own cost is what was added to it.
const spentBefore = bench.app.getSetting<number>("cost.total", 0);
let ai: TrackerAi | undefined;
let panel: Panel | null = null;
let readBy = "the scripted stand-in";

if (!standIn) {
  // The AI the app would have read: the tracker's own, otherwise the note-taker's, otherwise the narrator's.
  const own = bench.app.getTracker();
  const notes = bench.app.getNoteTaker();
  const narrator = bench.app.getNarrator();
  if (!bench.narrator) stop("No AI is set up. Open Cerberus, add a connection in Settings, and run this again.");
  if (bench.narrator.kind === "standin") stop("The AI set up in Settings is the stand-in. For a dry run, use --stand-in.");
  const notesConnection = notes.connectionId ?? narrator.connectionId;
  const connectionId = own.connectionId ?? notesConnection;
  const connection = connectionId === null ? undefined : bench.app.getConnection(connectionId);
  if (!connection) stop("No AI is set up for the tracker. Open Cerberus, add a connection in Settings, and run this again.");
  const notesModel = notes.model.trim() || (notesConnection === narrator.connectionId ? narrator.model.trim() : "");
  const model = flags.get("--model")?.trim() || own.model.trim() || (connectionId === notesConnection ? notesModel : "");
  ai = { connectionId: connection.id, model, effort: (effortGiven as Effort | undefined) ?? own.effort };
  readBy = `${connection.name}, ${model || connection.default_model || "its default model"}, effort ${ai.effort}`;

  // The narrator is the real one. The note-taker beside the tracker is the stand-in's: its notes are not what is tested.
  process.env.CERBERUS_STANDIN_DELAY_MS = "0";
  const standin = bench.app.createConnection({ name: "Stand-in (tracker in a story)", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false });
  bench.app.setNoteTaker({ ...notes, enabled: true, connectionId: standin.id, model: "" });
  panel = await panelFor(bench.app);
}

show([
  title,
  "",
  `The story:   ${turns} turns in one world, written as it goes`,
  `Written by:  ${standIn ? "the scripted stand-in" : `${bench.narrator?.name ?? ""}, ${bench.narratorModel}`}`,
  `Read by:     ${readBy}`,
  ...(panel ? panelLines(panel) : ["A dry run: it shows that the tool plays and counts, and nothing about how well a model reads. No judge marks it."]),
  ...(standIn ? [] : [`It asks the narrator ${turns} times, the tracker's AI ${turns + 1} times, and each judge ${turns} times.`]),
]);
if (!standIn && !(await confirm(new Set(flags.keys())))) bench.close(0);

let report;
try {
  report = await playLive(bench, script, live, {
    turns,
    ...(ai ? { ai } : {}),
    onStep: (done, total) => {
      if (!standIn && (done % 4 === 0 || done === total)) console.log(`  ${done} of ${total} turns played`);
    },
  });
} catch (err) {
  if (err instanceof ScriptStopped) {
    show([`${title} stopped: ${err.message}`, err.detail].filter(Boolean));
    bench.close(2);
  }
  throw err;
}

let marks: LiveMark[] | null = null;
if (panel) {
  marks = await judgeLive(panel, report, (done, total) => {
    if (done % 6 === 0 || done === total) console.log(`  ${done} of ${total} readings marked`);
  });
}
const score = scoreLive(report, marks);

const value = (c: Count): string => {
  const informational = ("atLeast" in c.bar && c.bar.atLeast <= 0) || ("atMost" in c.bar && c.bar.atMost >= c.of && c.of > 0);
  const bar = informational ? "" : "atLeast" in c.bar ? `   needs ${c.bar.atLeast}` : `   at most ${c.bar.atMost}`;
  const where = c.where.length > 0 && c.where.length <= 12 ? `   replies ${[...new Set(c.where)].join(", ")}` : "";
  const figure = "atMost" in c.bar || ("atLeast" in c.bar && c.bar.atLeast <= 0) ? `${c.got}` : `${c.got} of ${c.of}`;
  return `${figure}${bar}${c.ok ? "" : "   NOT MET"}${where}`;
};
const verdict = standIn ? (score.passed ? "the tool played and counted" : "the tool did not play through") : score.passed ? "PASSED" : "NOT PASSED";
const lines = [`${title}: ${verdict}`, "", ...score.counts.map((c) => row(c.label, value(c)))];
if (score.misses.length > 0) lines.push("", "What went wrong, reply by reply", ...score.misses.map((m) => `  ${m}`));
if (score.ties.length > 0) lines.push("", "Where the judges were split in half, for a person to read", ...score.ties.map((t) => `  ${t}`));
if (score.thrownOut.length > 0) lines.push("", "What the app threw out of the tracker's reports", ...score.thrownOut.map((r) => `  ${String(r.times).padStart(3)}  ${r.reason}`));
if (!standIn) {
  lines.push("", `The run took ${bench.minutes()} minutes and cost $${(bench.app.getSetting<number>("cost.total", 0) - spentBefore).toFixed(2)} where the AI reports one. The judges' own requests are not in that figure.`);
  const saved = join(bench.dataDir, `tracker-live-${bench.stamp}.json`);
  writeFileSync(saved, `${JSON.stringify({ writtenBy: `${bench.narrator?.name ?? ""}, ${bench.narratorModel}`, readBy, judges: panel?.judges ?? [], score, marks, report }, null, 1)}\n`);
  lines.push(`The whole story and every reading are saved in ${saved}`);
}
show(lines);
bench.close(score.passed ? 0 : 1);
