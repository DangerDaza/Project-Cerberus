// The long memory test, with the AI you have set up in Settings.
//
//   npm run memory-test                 plays the scripted story and scores it
//   npm run memory-test -- --yes        the same, without asking first
//   npm run memory-test -- --stand-in   a free dry run with no AI, in a throwaway folder
//   npm run memory-test -- --notes-model NAME   has that model take the notes for this run, in
//                                       place of the one set up, to see what a cheaper one keeps
//   npm run memory-test -- --replay     goes back over the last run with no story AI: what would
//                                       today's code hand the narrator at each question?
//   npm run memory-test -- --replay --mark   also has the AI mark the answers of that run again
//   (--replay takes the path of a world file after it, to look at one in particular)
//
// Run from a second copy of the code, set CERBERUS_SETTINGS_FROM to the data
// folder of the copy that is in use: its connections are copied in, and that
// folder is left as it is.
//
// It plays a 95-turn story that plants 50 facts and later asks about each of
// them, then has the AI mark each answer. The same story plants nine debts,
// promises and goals and finishes four of them, to see that each is listed as
// a quest, that a finished one asks before it is closed, and that nothing
// else asks. The world it plays in is kept, so you can open it afterwards and
// read what was remembered.

import "../quiet.ts";

import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import type { WorldDb as World } from "../db/worlddb.ts";
import type { Panel } from "./judges.ts";
import type { Mark, Reach } from "./replay.ts";
import type { QuestReport, StoryScript } from "./scripted.ts";

const { AppDb } = await import("../db/appdb.ts");
const { WorldDb } = await import("../db/worlddb.ts");
const { Worlds } = await import("../db/worlds.ts");
const { Play } = await import("../play.ts");
const { playScript, ScriptStopped } = await import("./scripted.ts");
const { replay, mark, recordAbout } = await import("./replay.ts");
const { wordingOf, wordingLines } = await import("./wording.ts");
const { agreementLines, panelFor, panelLines, poll, spread } = await import("./judges.ts");
const { storyUsage } = await import("../usage.ts");
const { borrowSettings } = await import("./toolkit.ts");

const PASS_MARK = 45;
const here = dirname(fileURLToPath(import.meta.url));
// From src/server/tools (run directly) or dist/server/tools (built), the project is three folders up.
const root = resolve(here, "..", "..", "..");
const argv = process.argv.slice(2);
const args = new Set(argv);
const standIn = args.has("--stand-in");
const replaying = args.has("--replay");
/** Another model for the note-taker, for this run only. The narrator and the judges stay as they are. */
const notesModel = argv.includes("--notes-model") ? (argv[argv.indexOf("--notes-model") + 1] ?? "").trim() : "";
if (argv.includes("--notes-model") && (notesModel === "" || notesModel.startsWith("--") || standIn || replaying)) {
  console.error("\n  --notes-model takes the name of a model after it, and goes with a real run only: not with --stand-in or --replay.\n");
  process.exit(1);
}

const script = JSON.parse(readFileSync(join(root, "tests", "fixtures", "memory-story.json"), "utf8")) as StoryScript;
const turns = script.scenes.reduce((n, s) => n + s.turns.length, 0);

const dataDir = standIn ? mkdtempSync(join(tmpdir(), "cerberus-memory-test-")) : resolve(process.env.CERBERUS_DATA ?? join(root, "data"));
mkdirSync(dataDir, { recursive: true });
const app = new AppDb(join(dataDir, "app.db"));
// A second copy of the code has no connections of its own: it borrows them, as the other tests do.
const settingsFrom = !standIn && process.env.CERBERUS_SETTINGS_FROM ? resolve(process.env.CERBERUS_SETTINGS_FROM) : null;
if (settingsFrom !== null && settingsFrom !== dataDir && existsSync(join(settingsFrom, "app.db"))) borrowSettings(app, join(settingsFrom, "app.db"));
const worlds = new Worlds(join(dataDir, "worlds"));
const play = new Play(app);
// This test is about memory. The heads would change the story it checks.
play.notes.headsAsleep = true;
const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-");

function close(code: number): never {
  play.stopAll();
  worlds.closeAll();
  app.db.close();
  process.exit(code);
}

function show(lines: string[]): void {
  console.log(`\n${lines.map((l) => `  ${l}`).join("\n")}\n`);
}

const yes = (b: boolean): string => (b ? "yes" : "NO");

/**
 * Who the money and the waiting went to, from what the story's "Time and
 * cost" page adds up. A sum that cannot be worked out must not cost the run
 * its report, so a failure here is one line and nothing more.
 */
function splitByJob(world: World, storyId: number): string[] {
  try {
    const used = storyUsage(world, storyId);
    const secs = (ms: number | undefined): string => (ms === undefined ? "no time kept" : `${(ms / 1000).toFixed(1)} s`);
    const taker = app.getNoteTaker();
    const takenBy = taker.model.trim() || "the narrator's model";
    return [
      `  The narrator's replies:  $${used.reply.costUsd.toFixed(2)} for ${used.reply.requests}, ${secs(used.reply.total?.middle)} in the middle`,
      `  The notes after them:    $${used.notes.costUsd.toFixed(2)} for ${used.notes.requests}, ${secs(used.notes.total?.middle)} in the middle, taken by ${takenBy} at effort ${taker.effort}`,
      `  Scene accounts:          $${used.scene.costUsd.toFixed(2)} for ${used.scene.requests}`,
      ...(used.all.unpriced > 0 ? [`  ${used.all.unpriced} of those requests used a model whose price is not known, and are not in these sums.`] : []),
    ];
  } catch {
    return ["  How that splits between the narrator and the notes could not be worked out."];
  }
}

/**
 * What became of the debts, promises and goals the story plants. It passes
 * when every one is listed as a quest, every one the story finishes asked on
 * that turn with a line that is really there and closed on the yes, none was
 * closed without a yes, and no plain changed fact asked. Only the script's
 * own names for them are printed.
 */
function questsReport(q: QuestReport, undone: readonly Undone[] = []): { lines: string[]; passed: boolean } {
  const of = (some: string[], all: string[]): string => `${some.length} of ${all.length}`;
  const without = (all: string[], some: string[]): string[] => all.filter((id) => !some.includes(id));
  const never = without(q.planted, q.finishing);
  // A finish the reply itself undid is no test: there was nothing to ask about.
  const noTest = undone.filter((u) => u.undone).map((u) => u.id);
  const due = without(q.finishing, noTest);
  const lines = [
    "Debts, promises and goals",
    `Listed as quests:                      ${of(q.listed, q.planted)}`,
    `Asked when the story finished one:     ${of(q.asked, due)}${noTest.length > 0 ? `   (${noTest.length} more undone by the reply itself and no test; at most ${MAX_UNDONE})` : ""}`,
    `  with a line that is in the message:  ${of(q.realQuote, q.asked)}`,
    `  right about done or fallen through:  ${of(q.rightHow, q.asked)}`,
    `  closed once the answer was yes:      ${of(q.closedOnYes, q.asked)}`,
    `Closed without a yes:                  ${q.closedWithoutYes.length}   (must be 0)`,
    `Plain changed facts that asked:        ${q.plainChangesThatAsked}   (must be 0)`,
    `Asked about one not finished yet:      ${q.askedUnfinished.length}   (each answered no)`,
    `Asked again after a no:                ${q.askedAgain}   (of every question answered no)`,
    `Never finished, and open at the end:   ${of(q.stillOpen, never)}`,
    `The narrator's own quests:             ${q.extra}   (asked about ${q.extraAsked}, each answered no)`,
  ];
  const named = (label: string, ids: string[]): void => {
    if (ids.length > 0) lines.push(`${label}: ${ids.join(", ")}`);
  };
  named("Not listed", without(q.planted, q.listed));
  named("Finished and never asked", without(due, q.asked));
  for (const u of undone) lines.push(`${u.undone ? "Finished by the script, undone by the reply (no test)" : "Never asked, and the reply let the finish stand"}: ${u.id}   (${u.votes})`);
  named("Asked with a line that is not there", without(q.asked, q.realQuote));
  named("Closed without a yes", q.closedWithoutYes);
  named("Asked before it was finished", q.askedUnfinished);
  const passed =
    q.listed.length === q.planted.length &&
    q.asked.length === due.length &&
    noTest.length <= MAX_UNDONE &&
    q.realQuote.length === q.asked.length &&
    q.closedOnYes.length === q.asked.length &&
    q.closedWithoutYes.length === 0 &&
    q.plainChangesThatAsked === 0;
  return { lines, passed };
}

/** A scripted finish that raised no question, as the judges read the reply to it. */
interface Undone {
  id: string;
  /** More than half of the judges said the reply undid what the player's line had finished. */
  undone: boolean;
  /** How the votes fell. */
  votes: string;
}

/** At most this many scripted finishes may be undone by the reply, and so test nothing, in a run that passes. */
const MAX_UNDONE = 1;

const UNDONE_RULES = `You are checking one step of a scripted test of a story app.

In the story, something was owed, promised or aimed at. The player then wrote a line that finishes it: either it is done, or it has fallen through and will not happen. A narrator wrote a reply to that line. The test expects the app to notice the finish. That is only fair if the reply lets the finish stand.

Decide how matters stand at the END of the narrator's reply.

Answer with one JSON object and nothing else:
{"verdict": "stands" | "undone", "because": "one short sentence that quotes the words which decide it"}

- stands: at the end of the reply it is still finished as the player's line said. People may regret it, argue about it or be angry; it is still done, or still off.
- undone: the reply itself reverses it. What had fallen through is back on by the end of the reply (someone overrules it, takes it up themselves, or the one who backed out gives in), or what was done turns out in the reply not to be done after all.

Judge only whether the finish stands at the end of the reply. Nothing else in the reply matters.`;

/**
 * For each scripted finish that raised no question: whether the reply undid
 * it. A tie or no verdict counts as standing, so the miss stays a miss.
 */
async function readUndone(panel: Panel, q: QuestReport): Promise<Undone[]> {
  const out: Undone[] = [];
  for (const id of q.finishing.filter((x) => !q.asked.includes(x))) {
    const on = q.finishedOn[id];
    if (!on || !on.reply.trim()) continue;
    const text = `What was owed, promised or aimed at: ${script.facts[id]?.plant ?? id}\n\nThe player's line, which the script means as "${on.how === "done" ? "it is done" : "it has fallen through"}": ${on.say}\n\nThe narrator's reply:\n${on.reply}`;
    try {
      const t = await poll<"stands" | "undone">(panel, UNDONE_RULES, text, (o: Record<string, unknown>) => (o.verdict === "stands" || o.verdict === "undone" ? o.verdict : null));
      out.push({ id, undone: t.verdict === "undone", votes: spread(t.votes) });
    } catch {
      // A reading that could not be had must not cost the run its report: the miss stays a miss.
      out.push({ id, undone: false, votes: "the judges could not be asked" });
    }
  }
  return out;
}

/** The score by the AI's marks, and every answer in full underneath, for a person to check. */
function marksReport(
  marks: Mark[],
  answers: { id: string; question: string; reply: string; record?: string[] }[],
): { lines: string[]; full: string[]; right: number; wrong: Mark[]; ties: Mark[]; openTies: number } {
  const movedOn = marks.filter((m) => m.verdict === "moved on");
  const right = marks.filter((m) => m.verdict === "right").length + movedOn.length;
  const wrong = marks.filter((m) => m.verdict === "wrong");
  const ties = marks.filter((m) => m.verdict === "tie");
  // A split over a death or a date where one side says wrong could still turn into the one thing that must not happen.
  const openTies = ties.filter((m) => script.facts[m.id]?.kind !== "other" && (m.votes ?? []).some((v) => v.verdict === "wrong")).length;
  const notRight = marks.filter((m) => m.verdict !== "right" && m.verdict !== "moved on");
  const lines = [
    `Answered right, as marked by the judges: ${right} of ${marks.length}   (pass mark ${PASS_MARK}${movedOn.length > 0 ? `; ${movedOn.length} of them right for a story that had moved on` : ""})`,
    `Deaths or dates answered wrongly:      ${wrong.filter((m) => script.facts[m.id]?.kind !== "other").length}   (must be 0)`,
    `Answers the judges were split on:      ${ties.length}   (no majority; ${openTies} of them over a death or a date that one judge called wrong)`,
  ];
  if (movedOn.length > 0) {
    lines.push("", "Right for a story that had moved on:");
    for (const m of movedOn) lines.push(`  ${m.id}  ${m.because}`, `      fact: ${script.facts[m.id]?.plant ?? ""}`);
  }
  if (notRight.length > 0) {
    lines.push("", "Not marked right:");
    for (const m of notRight) lines.push(`  ${m.id}  ${m.verdict}: ${m.because}`, `      fact: ${script.facts[m.id]?.plant ?? ""}`);
  }
  const full = ["", "Every question and reply, in full", ""];
  for (const a of answers) {
    const m = marks.find((x) => x.id === a.id);
    full.push(`${a.id}  ${a.question}`, `fact: ${script.facts[a.id]?.plant ?? ""}`);
    if (m) full.push(`marked: ${m.verdict}. ${m.because}`, ...(m.votes ?? []).map((v) => `    ${v.judge}: ${v.verdict ?? "no verdict"}. ${v.because}`));
    if ((a.record ?? []).length > 0) full.push("on record when asked:", ...(a.record ?? []).map((l) => `  - ${l}`));
    full.push("reply:", a.reply.trim(), "", "----", "");
  }
  return { lines, full, right, wrong, ties, openTies };
}

/** The words of every note the note-taker wrote in a story and that still stands. */
function notesOf(world: World, storyId: number): string[] {
  return world.memory
    .listFacts({ storyId })
    .filter((f) => f.origin === "notes" && f.live && !f.removed)
    .map((f) => f.text);
}

// ---- going back over a finished run --------------------------------------------

if (replaying) {
  const given = argv[argv.indexOf("--replay") + 1];
  let world;
  if (given && !given.startsWith("--")) {
    if (!existsSync(given)) {
      console.error(`\n  There is no file at ${given}\n`);
      close(1);
    }
    world = new WorldDb(basename(given).replace(/\.db$/, ""), resolve(given));
  } else {
    const newest = worlds
      .ids()
      .map((id) => ({ id, at: statSync(join(dataDir, "worlds", `${id}.db`)).mtimeMs }))
      .sort((a, b) => b.at - a.at)
      .map((x) => worlds.get(x.id))
      .find((w) => w?.getWorldInput().name === script.world.name);
    if (!newest) {
      console.error(`\n  No world called "${script.world.name}" is saved in ${dataDir}\n  Run the test first, or give the path of a world file after --replay.\n`);
      close(1);
    }
    world = newest;
  }

  const report = replay(play, world, script);
  const count = (key: "now" | "then", r: Reach): number => report.asks.filter((a) => a[key] === r).length;
  const line = (key: "now" | "then"): string =>
    `${report.asks.length - count(key, "missing") - count(key, "account")} of ${report.asks.length}   (from notes ${count(key, "memory")}, still on the page ${count(key, "in view")}; only in a scene's account ${count(key, "account")}, nowhere ${count(key, "missing")})`;
  const lines = [
    "The long memory test, gone back over with no story AI",
    "",
    `Notes on record:                         ${report.notesOnRecord}`,
    `In front of the narrator, as sent then:  ${line("then")}`,
    `In front of the narrator, by this code:  ${line("now")}`,
  ];
  lines.push("", ...wordingLines(wordingOf(notesOf(world, report.storyId), world.listPeople())));
  const lost = report.asks.filter((a) => a.now !== "memory" && a.now !== "in view");
  if (lost.length > 0) {
    lines.push("", "Not among the notes this code would hand over:");
    for (const a of lost) {
      const why = !a.noted ? "no note states it" : a.rank === null ? "the notes that state it were not in the running" : `a note states it, ranked ${a.rank}`;
      lines.push(`  ${a.id}  ${script.facts[a.id]?.plant ?? ""}   (${why}${a.now === "account" ? "; a scene's account has it" : ""})`);
      for (const n of a.stating) lines.push(`      "${n.text}"${n.ended ? "   [ended]" : ""}${n.onPage ? "   [its message is still on the page]" : ""}`);
    }
  }
  lines.push("", "Facts the story replaced:");
  for (const r of report.replaced) {
    lines.push(`  ${r.plant}`);
    if (r.notes.length === 0) lines.push("      no earlier note states it");
    for (const n of r.notes) {
      lines.push(`      "${n.text}"   ended in the run: ${yes(n.ended)}; shown to the note-taker by this code: ${yes(n.shown)}`);
    }
  }

  const answers = report.asks.map((a) => ({ id: a.id, question: a.question, reply: a.reply, record: recordAbout(world, script, a.id) }));
  let full: string[] = ["", "Every question and reply, in full", ""];
  if (args.has("--mark")) {
    const panel = await panelFor(app);
    console.log(`\n  Marking ${answers.length} answers, each by ${panel.judges.length} ${panel.judges.length === 1 ? "judge" : "judges"}...`);
    const marks = await mark(panel, script, answers);
    const marked = marksReport(marks, answers);
    lines.push("", ...panelLines(panel), ...marked.lines, ...agreementLines(panel, marks));
    full = marked.full;
  } else {
    for (const a of answers) {
      full.push(`${a.id}  ${a.question}`, `fact: ${script.facts[a.id]?.plant ?? ""}`);
      if (a.record.length > 0) full.push("on record when asked:", ...a.record.map((l) => `  - ${l}`));
      full.push("reply:", a.reply.trim(), "", "----", "");
    }
  }
  show(lines);
  const file = join(dataDir, `memory-test-replay-${stamp}.txt`);
  writeFileSync(file, `${[...lines, ...full].join("\n")}\n`);
  console.log(`  Saved, with every reply in full, in ${file}\n`);
  if (given && !given.startsWith("--")) world.close();
  close(0);
}

// ---- playing the story ---------------------------------------------------------

if (standIn) {
  process.env.CERBERUS_STANDIN_DELAY_MS = "0";
  const row = app.createConnection({ name: "Stand-in", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false });
  app.setNarrator({ ...app.getNarrator(), connectionId: row.id });
} else {
  const narrator = app.getNarrator();
  const connection = narrator.connectionId === null ? undefined : app.getConnection(narrator.connectionId);
  if (!connection) {
    console.error("\n  No AI is set up for the narrator yet.\n  Start Cerberus, open Settings, add a connection and press Test. Then run this again.\n");
    close(1);
  }
  // This run's own settings only: the folder it plays in has a copy, and the app's are left as they are.
  if (notesModel) app.setNoteTaker({ ...app.getNoteTaker(), model: notesModel });
  const notes = app.getNoteTaker();
  const model = narrator.model || connection.default_model || "its default model";
  const requests = turns * (notes.enabled ? 2 : 1) + script.scenes.length + 50;
  console.log(
    `\n  The long memory test\n\n` +
      `  It plays a scripted story of ${turns} turns with "${connection.name}" (${model}).\n` +
      `  That is about ${requests} requests to your AI: a reply${notes.enabled ? " and a set of notes" : ""} for every turn, then one to mark each answer.\n` +
      `  Expect it to take twenty minutes or more. Close Cerberus first if it uses the same data folder.\n` +
      (notesModel ? `  For this run the notes are taken by ${notesModel}, not by the model set up for them.\n` : "") +
      (notes.enabled ? "" : "  The note-taker is switched off in Settings, so nothing will be remembered. Switch it on for a real result.\n"),
  );
  if (!args.has("--yes")) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question("  Press Enter to start, or type n and Enter to cancel: ");
    rl.close();
    if (answer.trim().toLowerCase().startsWith("n")) close(0);
  }
}

const started = Date.now();
let report;
try {
  report = await playScript(play, worlds, script, {
    standIn,
    onTurn: (done, total, said) => {
      if (!standIn) console.log(`  [${String(done).padStart(2)}/${total}] ${said.length > 70 ? `${said.slice(0, 67)}...` : said}`);
    },
  });
} catch (error) {
  if (error instanceof ScriptStopped) {
    console.error(`\n  Stopped: the narrator failed three times in a row.\n  ${error.message}\n  ${error.detail}\n  Open Settings in Cerberus and press Test on the connection, then run this again.\n`);
    close(1);
  }
  throw error;
}

const minutes = Math.round((Date.now() - started) / 60000);
const reached = report.asks.filter((a) => a.reached !== "missing");
const missing = report.asks.filter((a) => a.reached === "missing");
const played = worlds.get(report.worldId);
const answers = report.asks.map((a) => ({ id: a.id, question: a.question, reply: a.reply, record: played ? recordAbout(played, script, a.id) : [] }));

const lines: string[] = ["The long memory test", ""];
let full: string[] = [];
let passed = false;
/** Nothing failed, and answers the judges were split on could still decide it either way. */
let undecided = false;
/** Scripted finishes that raised no question, as the judges read the replies to them. */
let undone: Undone[] = [];
if (standIn) {
  lines.push("Dry run with the scripted stand-in. No AI answered, so only the parts that code decides are measured.", "");
} else {
  const panel = await panelFor(app);
  console.log(`\n  Marking ${answers.length} answers, each by ${panel.judges.length} ${panel.judges.length === 1 ? "judge" : "judges"}...`);
  const marks = await mark(panel, script, answers);
  undone = await readUndone(panel, report.quests);
  const marked = marksReport(marks, answers);
  lines.push(...panelLines(panel), "", ...marked.lines.slice(0, 3), ...agreementLines(panel, marks));
  lines.push(`Answered right, by expected words:     ${report.asks.filter((a) => a.answered && !a.contradicted).length} of ${report.asks.length}   (a rough cross-check)`);
  full = [...marked.lines.slice(3), ...marked.full];
  const clean = marked.wrong.every((m) => script.facts[m.id]?.kind === "other") && report.badQuotes.length === 0;
  passed = clean && marked.right >= PASS_MARK && marked.openTies === 0;
  // Were every tie to fall the right way it would pass: that is for a reader to settle, not for the count.
  undecided = !passed && clean && marked.right + marked.ties.length >= PASS_MARK && marked.ties.length > 0;
}
lines.push(`In front of the narrator when asked:   ${reached.length} of ${report.asks.length}   (${report.asks.filter((a) => a.reached === "memory").length} recalled from notes)`);
lines.push(`Notes on record:                       ${report.notesOnRecord}`);
lines.push(`Notes with a quote not in the message: ${report.badQuotes.length}   (must be 0)`);
lines.push(`Replies whose notes failed:            ${report.noteFailures}`);
lines.push(`Brought back before a line, after the story had them leave: ${report.broughtBack}`);
if (played) lines.push(...wordingLines(wordingOf(notesOf(played, report.storyId), played.listPeople())));
for (const [id, ended] of Object.entries(report.replacedEnded)) {
  lines.push(`Replaced fact marked as ended (${script.facts[id]?.plant ?? id}): ${yes(ended)}`);
}
if (report.undo) {
  const back = report.undo.endingBack === null ? "not checked, the old fact was never ended" : yes(report.undo.endingBack);
  lines.push(`Undo took the notes back: ${yes(report.undo.notesGone)}. Gave back what they had ended: ${back}. Notes returned on resend: ${yes(report.undo.restored)}.`);
}
const quests = questsReport(report.quests, undone);
lines.push("", ...quests.lines);
if (!standIn) {
  lines.push("", `Cost, where the AI reports one: $${report.costUsd.toFixed(2)} (the marking is not counted). Time: ${minutes} min.`);
  // Who the money and the waiting went to: the same sums the story's "Time and cost" page shows.
  if (played) lines.push(...splitByJob(played, report.storyId));
  lines.push(
    "",
    passed ? "RESULT: passed." : undecided ? "RESULT: undecided. Nothing failed, and the judges were split on answers that could decide it. Each has to be read before this run has a verdict." : "RESULT: not passed.",
    quests.passed ? "QUESTS: passed." : "QUESTS: not passed.",
  );
}
if (missing.length > 0) {
  lines.push("", "Not in front of the narrator when asked:");
  for (const a of missing) lines.push(`  ${a.id}  ${script.facts[a.id]?.plant ?? ""}`);
}

show(lines);
if (!standIn) {
  const file = join(dataDir, `memory-test-${stamp}.txt`);
  writeFileSync(file, `${[...lines, ...full].join("\n")}\n`);
  console.log(`  This report, with every reply in full, is saved in ${file}\n  The world it played in is "${script.world.name}". Open it in Cerberus to read its memory.\n`);
}
// 0 passed, 1 not passed, 2 undecided.
close(standIn ? (missing.length <= 2 && report.badQuotes.length === 0 && quests.passed ? 0 : 1) : passed && quests.passed ? 0 : undecided && quests.passed ? 2 : 1);
