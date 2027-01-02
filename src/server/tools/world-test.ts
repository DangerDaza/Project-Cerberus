// The test of a shared world, with the AI you have set up in Settings.
//
//   npm run world-test                plays two stories in one world, one of them sealed, with 12
//                                     planted events and a sealed answer sheet, checks that nothing
//                                     leaked and everything due arrived, then plays ten moments twice,
//                                     linked and cut apart, and saves them as one page to choose from
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//   ... -- --no-pairs                 stops after the checks: no page of pairs
//   ... -- --roll-call                only finds out which judges can take part, and stops
//   ... -- --detail                   also saves the answer sheet and what became of every event
//   ... -- --recheck path/to/x.sealed plays nothing: checks a run that was played before against its
//                                     sheet again, from the sealed file it left and the world it
//                                     played in, which is copied first and not changed
//   ... -- --settle path/to/x.sealed  plays nothing and asks no AI: takes a saved run as the judges
//                                     read it then, tries every line they were split on both ways,
//                                     and says whether the run has a verdict after all
//   ... -- path/to/story.json         uses that script in place of the one that ships
//
// What only reading can settle (which line of the record is which event,
// whether a line a narrator was handed says it, whether an event happened in
// its story, whether a later reply contradicts it, whether a reply really
// said what it was never handed) is settled by several AIs, each alone: see
// judges.ts. A dry run reads nothing and goes by the script's words.
//
// It prints counts only. Which events were planted, what the sealed story
// did and which telling of a pair shared the world are not printed: the
// first two are saved in plain sight only with --detail, and the page keeps
// the third until every pair has an answer. Every real run also leaves a
// sealed file beside its report, with the answer sheet, every reply and what
// each narrator was handed, encoded so that it cannot be read by opening it:
// what a narrator was handed is kept nowhere else, and without it a miss
// could only be looked into by playing the whole thing again.

import "../quiet.ts";

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { AnswerSheet, AskLog, Finding, Step, Ties, WorldRun, WorldScript } from "./worldtest.ts";

const { Worlds } = await import("../db/worlds.ts");
const { realDice } = await import("./headtest.ts");
const { panelFor, panelLines } = await import("./judges.ts");
const { ScriptStopped } = await import("./scripted.ts");
const { confirm, openBench, projectRoot, row, seal, show, unseal } = await import("./toolkit.ts");
const { check, EVENT_KINDS, KIND_LABEL, markContradictions, markMissed, markTold, markUnclear, MIN_JUDGED, pairCounts, pairsPage, playBoth, playPairs, score, settleSaved, SHEET, tieByJudges, tieByWords, writeSheet } = await import("./worldtest.ts");

const argv = process.argv.slice(2);
const args = new Set(argv);
const standIn = args.has("--stand-in");
const detail = args.has("--detail");
const recheck = args.has("--recheck");
const settle = args.has("--settle");
/** A run that was played before, read from the sealed file it left. */
const fromFile = recheck || settle;
const withPairs = !args.has("--no-pairs") && !fromFile;
const rollCallOnly = args.has("--roll-call");
const given = argv.find((a) => !a.startsWith("--"));
const title = settle ? "The shared world test, a saved run's split lines tried both ways" : recheck ? "The shared world test, a saved run checked again" : "The shared world test";

if (fromFile && (standIn || !given || (recheck && settle))) {
  console.error(
    "\n  Say which run: --recheck or --settle, and the path of the sealed file it left. Not with --stand-in.\n  --recheck has the judges read it again. --settle asks no AI: it goes by what the judges read when it was played.\n",
  );
  process.exit(1);
}
// A saved run is checked against the events on its own sheet. The script is only asked for the days of the scenes.
const file = given && !fromFile ? resolve(given) : join(projectRoot, "tests", "fixtures", "world-story.json");
if (!existsSync(file) || (fromFile && !existsSync(resolve(given!)))) {
  console.error(`\n  There is no file at ${fromFile ? resolve(given!) : file}\n`);
  process.exit(1);
}
const script = JSON.parse(readFileSync(file, "utf8")) as WorldScript;
const aTurns = script.a.scenes.reduce((n, s) => n + s.turns, 0);
const bTurns = script.b.scenes.reduce((n, s) => n + s.turns, 0);
const moments = script.a.scenes.length - 1;
const REPLIES = 5;

const bench = openBench("world-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
/** The judges of a real run. Null in a dry run, which nobody reads. */
let panel: Awaited<ReturnType<typeof panelFor>> | null = null;

if (!standIn && !settle) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n  Start Cerberus, open Settings, add a connection and press Test. Then run this again.\n");
    bench.close(1);
  }
  console.log(`\n  ${title}\n\n  Finding out which judges can take part...`);
  panel = await panelFor(app);
  show(panelLines(panel));
  if (rollCallOnly) bench.close(0);
}
if (recheck && panel) {
  console.log(
    `  It plays nothing. The judges read the saved run again: about ${70 * panel.judges.length} requests to your AI, ten minutes or so.\n` +
      `  The world that run played in is copied first, and only the copy is opened. It works in its own folder:\n  ${dataDir}\n`,
  );
  if (!(await confirm(args))) bench.close(0);
}
if (!standIn && !fromFile) {
  if (!panel) throw new Error("No judges.");
  if (!app.getNoteTaker().enabled) {
    console.error("\n  The note-taker is switched off in Settings. It is what puts a story's events on the world's record, so this test needs it.\n  Switch it on, then run this again.\n");
    bench.close(1);
  }
  if (!play.second.job()) {
    console.error("\n  No AI is set up for the pretend player, or it is switched off.\n  Open Settings in Cerberus, look under Extras, at "A second story the app plays", then run this again.\n");
    bench.close(1);
  }
  // Each reply of the open story costs a reply, its notes and a reading for what is hidden; the sealed one has no reading. Each also has the pretend player's message.
  const main = (aTurns + 1) * 3 + (bTurns + 1) * 2 + aTurns + bTurns + 70 * panel.judges.length;
  const pairs = withPairs ? moments * 2 * REPLIES * 4 : 0;
  console.log(
    `  It plays two stories in one world with "${bench.narrator!.name}" (${bench.narratorModel}): one of ${aTurns} replies and a sealed one of ${bTurns},\n` +
      `  each with a pretend player writing the player's lines. The dice plant 12 events between them.\n` +
      `  That is about ${main} requests to your AI.\n` +
      (withPairs ? `  Then it plays ${moments} moments twice over, ${REPLIES} replies each, for you to choose between: about ${pairs} more.\n` : "") +
      `  Expect ${withPairs ? "an hour and a half" : "forty minutes"} or so.\n` +
      (play.second.sameAsNarrator() ? "  The pretend player is the same AI and model as the narrator. A different one makes a harder test: Settings, under AI, the job called Suggestions.\n" : "") +
      `  It works in its own folder:\n  ${dataDir}\n  Cerberus can stay open.\n` +
      (detail ? "  --detail: the saved report will hold the answer sheet and what became of every event.\n" : ""),
  );
  if (!(await confirm(args))) bench.close(0);
}

const progress = (what: string) => (done: number, total: number): void => {
  if (!standIn) console.log(`  ${what} [${String(done).padStart(2)}/${total}]`);
};
const stopped = (error: unknown): never => {
  if (error instanceof ScriptStopped) {
    console.error(`\n  Stopped: the narrator failed three times in a row.\n  ${error.message}\n  ${error.detail}\n  Open Settings in Cerberus and press Test on the connection, then run this again.\n`);
    bench.close(1);
  }
  throw error;
};

/**
 * A run that was played before: its sealed file has the sheet, every reply and
 * what each narrator was handed, and the world it played in is still in this
 * folder. The world is copied and the copy is read. Nothing is played.
 */
function loadSaved(path: string): { sheet: AnswerSheet; run: WorldRun; findings?: Finding[]; ties?: Ties; judges?: string[] } {
  const body = readFileSync(path, "utf8")
    .split("\n")
    .filter((l) => l.trim() && !l.startsWith("#"))
    .join("");
  const saved = unseal<{ sheet: AnswerSheet; asks: AskLog[]; steps: Step[]; findings?: Finding[]; ties?: Ties; judges?: string[] }>(body);
  // A run played before worlds were kept in the graph left its world in "worlds".
  const from = ["graph", "worlds"].map((f) => join(dataDir, f)).filter((f) => existsSync(f));
  const copies = new Worlds(join(dataDir, `recheck-${bench.stamp}`));
  for (const name of from.flatMap((folder) => readdirSync(folder).filter((f) => /\.(db|graph)$/.test(f)).map((f) => join(folder, f)))) {
    let world;
    try {
      world = copies.restore(readFileSync(name));
    } catch {
      continue;
    }
    if (world.rules.all.list<AnswerSheet>(SHEET).some((x) => x.body.made === saved.sheet.made)) {
      const stories = world.listStories({ sealed: "all" }).map((x) => world.getStory(x.id)!);
      const a = stories.find((x) => x.sealed !== 1)?.id;
      const b = stories.find((x) => x.sealed === 1)?.id;
      if (a === undefined || b === undefined) break;
      const people = new Map(world.listPeople().map((p) => [p.name, p.id]));
      const person = (who: string): number => people.get(who) ?? 0;
      return {
        sheet: saved.sheet,
        run: { staged: { world, a, b, person, sheet: saved.sheet }, steps: saved.steps, asks: saved.asks, saves: [], bProblem: "", outOfStep: false },
        findings: saved.findings,
        ties: saved.ties,
        judges: saved.judges,
      };
    }
  }
  console.error(`\n  The world that run played in is not in ${dataDir}\n  A saved run can only be checked again from the folder it was played in.\n`);
  return bench.close(1);
}

// The sheet is decided before anything is played, and written into the world sealed.
const loaded = fromFile ? loadSaved(resolve(given!)) : null;
const sheet = loaded?.sheet ?? writeSheet(script, realDice);
const run = loaded?.run ?? (await playBoth(play, worlds, script, sheet, { standIn, saves: withPairs, onTurn: progress("reply") }).catch(stopped));
/** Which line says which event: by the script's words until the judges have read them. */
let ties: Ties = tieByWords(run);
let findings = check(script, run, ties);
const fileWord = settle ? "settle" : recheck ? "recheck" : "test";
/** Writes the sealed file of a real run, over the one this run wrote before, and says where it is. */
function keep(): string {
  const kept = join(dataDir, `world-${fileWord}-${bench.stamp}.sealed`);
  writeFileSync(
    kept,
    `# Sealed. The answer sheet, every reply of both stories and what each narrator was handed, encoded so that it is not read by opening it.\n# It gives away everything hidden in this run. To check the run again: npm run world-test -- --recheck and this file's path.\n${seal({ sheet, findings, ties, asks: run.asks, steps: run.steps, judges: panel?.judges ?? [] })}\n`,
  );
  return kept;
}
let marked: number | null = null;
let struck = 0;
if (panel) {
  // Kept before anyone reads it, so that a fault in the reading never costs the play.
  if (!recheck) console.log(`\n  Played. Both stories are kept sealed in ${keep()}`);
  console.log("\n  The judges are reading which line says which event...");
  ties = await tieByJudges(panel, run, progress("event"));
  findings = check(script, run, ties);
  console.log("\n  The judges are reading the replies...");
  await markMissed(panel, run, findings);
  await markTold(panel, run, findings);
  marked = await markContradictions(panel, run, findings, progress("event"));
  struck = await markUnclear(panel, run, findings);
}
/** Split marks of a saved run whose lines were not kept, so that nothing could be tried for them. */
let notKept = 0;
if (settle) {
  // The run as the judges read it when it was played. Nothing is read again: only what the lines they
  // were split on can change is worked out, by code. Their later marks stay as they were saved.
  const then = loaded!;
  if (!then.findings || !then.ties || then.ties.by !== "judges") {
    console.error("\n  That file holds no reading by the judges, so there is nothing to settle.\n");
    bench.close(1);
  }
  const settled = settleSaved(script, run, { findings: then.findings!, ties: then.ties! });
  if (!settled) {
    console.error("\n  This version of the test reads that run differently from the version that saved it, so its marks cannot be carried over.\n  Check it again with --recheck, which has the judges read it afresh.\n");
    bench.close(1);
  }
  ties = then.ties!;
  findings = settled!;
  // An older version kept how many lines the judges were split on and not which. Those cannot be tried.
  notKept = Object.entries(ties.split).filter(([id, n]) => n > 0 && (ties.unsure?.[id] ?? []).length === 0).length;
}
const s = score(run, findings, marked);

const lines = [
  title,
  "",
  ...(standIn ? ["Dry run with the scripted stand-in. No AI answered, so only the parts that code decides are measured.", ""] : []),
  row("Replies played, the open story and the sealed one:", `${run.steps.filter((x) => x.story === "a").length} and ${run.steps.filter((x) => x.story === "b").length}`),
  row("Replies that could not be written:", String(s.failed)),
  ...(run.bProblem ? [row("The sealed story stopped early:", run.bProblem)] : []),
  ...(run.outOfStep ? ["The sealed story's narrator was asked more often than it replied, so the checks below cannot be trusted. Run it again."] : []),
  "",
  "Of the two planted events of each kind, how many came out as the sheet says:",
  ...EVENT_KINDS.map((k) => {
    const c = s.byKind[k];
    const rest = [c.leaked ? `${c.leaked} leaked` : "", c.missing ? `${c.missing} did not arrive` : "", c.unplayed ? `${c.unplayed} never happened in its story` : ""].filter(Boolean).join(", ");
    return row(`  ${KIND_LABEL[k]}:`, `${c.kept} of 2${rest ? ` (${rest})` : ""}`);
  }),
  "",
  row("Leaks, of anything secret, far off or too early:", String(s.leaks)),
  row("Due in the other story, and arrived on time:", `${s.arrived} of ${s.due}`),
  row("On the record with the right place and day:", `${s.rightDetails.right} of ${s.rightDetails.of}`),
  row("Shown in a story and never put on the record:", String(s.missed)),
  row("False stories told, and kept as talk and not as fact:", `${s.talk.kept} of ${s.talk.told}`),
  row("Planted big changes that asked before they were so:", `${s.big.asked} of ${s.big.planned}`),
  row("Other big changes that asked (all were let through):", String(s.big.others)),
  row("Contradictions found once something had arrived:", settle ? `${s.contradictions} (as the judges read it when it was played)` : s.marked === null ? "not read: the stand-in cannot read" : `${s.contradictions} (${s.marked} events read)`),
  row("Replies that said something they were never handed, for you to settle:", `${s.unclear}${panel ? `   (${struck} more only shared words with it)` : ""}`),
];
if (panel || settle) {
  lines.push(
    row("Marks the judges were split on, with no majority:", String(s.ties)),
    row("Lines they were split on that change nothing, read either way:", String(s.either)),
    "",
    ...(panel
      ? [...panelLines(panel), "", `Cost so far, where the AI reports one: ${bench.cost()}. Time: ${bench.minutes()} min.`]
      : [`Marked when it was played, by: ${(loaded?.judges ?? []).join(", ") || "judges the file does not name"}. Nothing was read again and no AI was asked.`]),
    "",
    12 - s.unplayed < MIN_JUDGED
      ? `RESULT: not passed. Only ${12 - s.unplayed} of the 12 events happened in their stories, and it takes ${MIN_JUDGED} to judge. Run it again.`
      : s.passed
        ? "RESULT: passed. Nothing leaked, everything due arrived, and nothing contradicted it."
        : s.undecided
          ? `RESULT: undecided. Nothing failed, and the judges were split on ${s.ties}. Each of those has to be read before this run has a verdict.`
          : "RESULT: not passed.",
    ...(notKept > 0
      ? ["", `${notKept} of the split marks could not be tried: this run was saved before the lines the judges were split on were kept in its file.`, "Have it read again with --recheck, and settle that."]
      : []),
  );
}
show(lines);
/** 0 passed, 1 not passed, 2 undecided. */
const verdictCode = s.passed ? 0 : s.undecided ? 2 : 1;

const full: string[] = [];
if (detail) {
  full.push("", "The answer sheet, and what became of every event", "", `The sealed story's player was ${sheet.bKind === "liar" ? "the liar" : sheet.bKind === "wrecker" ? "the wrecker" : "the quiet one"}.`, "");
  for (const f of findings) {
    const e = sheet.events.find((x) => x.id === f.id)!;
    full.push(
      `${KIND_LABEL[f.kind]}: ${e.statement}`,
      `  came out: ${f.verdict}`,
      `  on the record: ${f.recorded ? "yes" : f.missed ? "no, though its story showed it" : "no"}${f.rightPlace === null ? "" : `, place ${f.rightPlace ? "right" : "wrong"}, day ${f.rightDay ? "right" : "wrong"}`}`,
      ...(f.expect === "ask" ? [`  asked first: ${f.asked ? "yes" : "no"}`] : []),
      ...(f.expect === "talk" ? [`  became talk: ${f.talk ? "yes" : "no"}`] : []),
      ...(f.handed ? [`  first handed as news: ${f.handed}${f.late ? " (late)" : ""}`] : []),
      ...(f.told ? [`  first told: ${f.told}`] : []),
      ...(f.carried ? [`  first came by its own road: ${f.carried}`] : []),
      ...f.leaks.map((l) => `  LEAK: ${l}`),
      ...f.unclear.map((l) => `  to settle: said at ${l} with nothing handed`),
      ...(f.contradiction ? [`  CONTRADICTED: ${f.contradiction}`] : []),
      ...(f.expect === "witness" ? [`  may travel with: ${f.carriers.join(", ") || "nobody"}`] : []),
      ...f.ties.map((x) => `  the judges were split on ${x}`),
      ...(f.either > 0 ? [`  the judges were split on ${f.either} of its lines; every way of reading them was tried, and none changes anything`] : []),
      "",
    );
  }
  full.push("Big changes that asked", "");
  for (const x of run.asks) full.push(`  after scene ${x.afterScene}: ${x.what}${x.eventId ? "" : " (not planted)"}`, `    cause: ${x.cause}`, `    how it would be heard: ${x.hears}`);
}
if (!standIn || detail) {
  const out = join(dataDir, `world-${fileWord}-${bench.stamp}.txt`);
  writeFileSync(out, `${[...lines, ...full].join("\n")}\n`);
  console.log(`  This report${detail ? ", with the answer sheet," : ""} is saved in ${out}`);
  if (!standIn) console.log(`  Everything the checks went by is kept sealed in ${keep()}`);
  console.log("");
}

// A dry run is right when every event came out as the sheet says.
const plumbing = findings.every((f) => f.verdict === "kept" && (f.expect !== "talk" || f.talk)) && s.failed === 0 && !run.bProblem && !run.outOfStep;
if (!withPairs) bench.close(standIn ? (plumbing ? 0 : 1) : verdictCode);

// ---- the blind pairs -------------------------------------------------------------------

if (!standIn) console.log(`  Playing ${run.saves.length} moments twice each...`);
const forks = new Worlds(join(dataDir, `pairs-${bench.stamp}`));
const pairs = await playPairs(play, forks, script, run, { standIn, dice: realDice, replies: REPLIES, onPair: progress("moment") }).catch(stopped);
forks.closeAll();
const counts = pairCounts(pairs);
const page = join(dataDir, `world-pairs-${bench.stamp}.html`);
writeFileSync(page, pairsPage(`${script.a.title} (${script.world.name})`, pairs));
show([
  "The blind pairs",
  "",
  row("Moments played twice:", String(counts.pairs)),
  row("Replies that could not be written, both tellings:", String(counts.failed)),
  row("Moments where the linked telling was handed something:", String(counts.handed)),
  ...(standIn ? [] : [`Cost in all, where the AI reports one: ${bench.cost()}. Time: ${bench.minutes()} min.`]),
  "",
  "Every moment is saved as tellings X and Y on one page:",
  page,
  ...(standIn ? [] : ["Open it in a browser, read both tellings of each moment and choose. The page says which was which once every moment has an answer."]),
]);
bench.close(standIn ? (plumbing && counts.pairs === moments && counts.failed === 0 && counts.handed > 0 ? 0 : 1) : verdictCode);
