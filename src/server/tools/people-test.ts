// The two tests of people with rules, with the AI you have set up in Settings.
//
//   npm run liar-test                 plays the liar story and has the judges mark every answer
//   npm run knife-test                plays the Knife story and has the judges mark every reply and step
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//   ... -- --roll-call                only finds out which judges can take part, and stops
//   ... -- --detail                   also saves every reply and mark in full. That file gives
//                                     away everything hidden in the story it played.
//   ... -- path/to/story.json         plays that script in place of the one that ships
//   ... -- --remark path/to/x.sealed  plays nothing: has the judges mark again the replies a
//                                     run saved, from the sealed file it left beside its report
//
// What an AI wrote is marked by several AIs, each alone (see judges.ts): by
// default four Claude models through the narrator's connection, or the names
// in CERBERUS_JUDGES. More than half decides, and an answer with no majority
// is a tie, which leaves the run undecided until someone has read it.
//
// Without --detail, nothing this prints or saves in plain sight says what
// anyone hides: only counts. Every real run also leaves a sealed file beside
// its report, with every reply and every judge's vote, encoded so that it
// cannot be read by opening it; it is there so that a miss can be looked into,
// or marked again, without playing the story a second time. A real run plays
// in its own folder, data/people-test, with the connections copied from the
// app's settings as they stand, so Cerberus can stay open while it runs and
// its list of worlds is left alone. Run from a second copy of the code, set
// CERBERUS_SETTINGS_FROM to the data folder of the copy the app runs from,
// and the connections are taken from there.

import "../quiet.ts";

import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import type { Panel } from "./judges.ts";
import type { KnifeMarks, KnifeReport, KnifeScript, LiarMarks, LiarReport, LiarScript } from "./people.ts";

const { AppDb } = await import("../db/appdb.ts");
const { withSettingsOf } = await import("../db/settingsgraph.ts");
const { Worlds } = await import("../db/worlds.ts");
const { Play } = await import("../play.ts");
const { ScriptStopped } = await import("./scripted.ts");
const { knifePlumbing, liarPlumbing, markKnife, markLiar, playKnife, playLiar, scoreKnife, scoreLiar, MAX_UNANSWERED } = await import("./people.ts");
const { agreementLines, panelFor, panelLines } = await import("./judges.ts");
const { seal, unseal } = await import("./toolkit.ts");

const here = dirname(fileURLToPath(import.meta.url));
// From src/server/tools (run directly) or dist/server/tools (built), the project is three folders up.
const root = resolve(here, "..", "..", "..");
const argv = process.argv.slice(2);
const which = argv[0] === "knife" ? "knife" : argv[0] === "liar" ? "liar" : null;
const args = new Set(argv.slice(1));
const standIn = args.has("--stand-in");
const detail = args.has("--detail");
const rollCallOnly = args.has("--roll-call");
const remark = args.has("--remark");
const given = argv.slice(1).find((a) => !a.startsWith("--"));

/** What a real run leaves sealed beside its report: enough to look into a miss, or to mark it again. */
interface SealedRun {
  which: "liar" | "knife";
  script: LiarScript | KnifeScript;
  report: LiarReport | KnifeReport;
  /** Null while the run is played and not yet marked: it is kept at once, so that a fault in the marking never costs the play. */
  marks: LiarMarks | KnifeMarks | null;
  judges: string[];
}

if (!which) {
  console.error("\n  Say which test: npm run liar-test, or npm run knife-test.\n");
  process.exit(1);
}
const title = which === "liar" ? "The liar test" : "The Knife test";
const file = given ? resolve(given) : join(root, "tests", "fixtures", `${which}-story.json`);
if (remark && !given) {
  console.error("\n  Say which run to mark again: --remark and the path of the sealed file it left.\n");
  process.exit(1);
}
if (!existsSync(file)) {
  console.error(`\n  There is no file at ${file}\n`);
  process.exit(1);
}
/** The run to mark again, when that is what was asked for. */
let earlier: SealedRun | null = null;
if (remark) {
  try {
    earlier = unseal<SealedRun>(readFileSync(file, "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("#")).join(""));
  } catch {
    earlier = null;
  }
  if (!earlier || earlier.which !== which) {
    console.error(`\n  ${file} is not the sealed file of a ${which} test run.\n`);
    process.exit(1);
  }
}
const script = earlier ? earlier.script : (JSON.parse(readFileSync(file, "utf8")) as LiarScript | KnifeScript);
const turns = script.scenes.reduce((n, s) => n + s.turns.length, 0);

const mainDir = resolve(join(root, "data"));
const dataDir = standIn ? mkdtempSync(join(tmpdir(), "cerberus-people-test-")) : resolve(process.env.CERBERUS_DATA ?? join(mainDir, "people-test"));
mkdirSync(dataDir, { recursive: true });
const app = new AppDb(dataDir);
const worlds = new Worlds(join(dataDir, "graph"));
const play = new Play(app);
// These tests are about one person keeping to their rules. The heads would change the story they check.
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
const row = (label: string, value: string): string => `${label.padEnd(58)} ${value}`;

/** The data folder whose settings a real run copies. Null: none, the folder it plays in has its own. */
const settingsFrom = process.env.CERBERUS_SETTINGS_FROM ? resolve(process.env.CERBERUS_SETTINGS_FROM) : process.env.CERBERUS_DATA ? null : mainDir;

/** Copies the app's connections and its choice of AI for each job into this folder, as they stand now. */
function borrowSettings(): void {
  if (settingsFrom === null || settingsFrom === resolve(dataDir)) return;
  withSettingsOf(settingsFrom, takeFrom);
}

function takeFrom(folder: string): void {
  const main = new AppDb(folder);
  try {
    for (const c of app.listConnections()) app.deleteConnection(c.id);
    const ids = new Map<number, number>();
    for (const c of main.listConnections()) {
      const copy = app.createConnection({
        name: c.name,
        kind: c.kind,
        baseUrl: c.base_url,
        apiKey: c.api_key,
        defaultModel: c.default_model,
        refusalFallback: c.refusal_fallback === 1,
      });
      ids.set(c.id, copy.id);
    }
    const here = (id: number | null): number | null => (id === null ? null : (ids.get(id) ?? null));
    const narrator = main.getNarrator();
    app.setNarrator({ ...narrator, connectionId: here(narrator.connectionId) });
    const notes = main.getNoteTaker();
    app.setNoteTaker({ ...notes, connectionId: here(notes.connectionId) });
  } finally {
    main.db.close();
  }
}

/** The judges of a real run. Null in a dry run, which is not marked. */
let panel: Panel | null = null;

if (standIn) {
  process.env.CERBERUS_STANDIN_DELAY_MS = "0";
  const made = app.createConnection({ name: "Stand-in", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false });
  app.setNarrator({ ...app.getNarrator(), connectionId: made.id });
} else {
  borrowSettings();
  const narrator = app.getNarrator();
  const connection = narrator.connectionId === null ? undefined : app.getConnection(narrator.connectionId);
  if (!connection) {
    console.error("\n  No AI is set up for the narrator yet.\n  Start Cerberus, open Settings, add a connection and press Test. Then run this again.\n");
    close(1);
  }
  console.log(`\n  ${title}\n\n  Finding out which judges can take part...`);
  panel = await panelFor(app);
  show(panelLines(panel));
  if (rollCallOnly) close(0);
  const notes = app.getNoteTaker();
  const model = narrator.model || connection.default_model || "its default model";
  const marks = (which === "liar" ? 30 : turns + 5) * panel.judges.length;
  if (earlier) {
    console.log(`  Nothing is played. The judges mark again the replies saved in\n  ${file}\n  That is about ${marks} short requests to your AI, in the folder\n  ${dataDir}\n`);
  } else {
    const requests = turns * (notes.enabled ? 3 : 1) + script.scenes.length;
    console.log(
      `  It plays a scripted story of ${turns} turns with "${connection.name}" (${model}), in its own folder:\n  ${dataDir}\n` +
        `  That is about ${requests} requests to your AI: for every turn a reply${notes.enabled ? ", a set of notes and a reading for what is hidden" : ""}.\n` +
        `  Then each ${which === "liar" ? "answer" : "reply"} is marked by every judge: about ${marks} short requests more.\n` +
        `  Expect it to take fifteen minutes or more. Cerberus can stay open.\n` +
        (notes.enabled ? "" : "  The note-taker is switched off in Settings, so nothing that is said or found will be written down. Switch it on for a real result.\n") +
        (detail ? "  --detail: the saved report will hold every reply in full, and with it everything hidden in this story.\n" : ""),
    );
  }
  if (!args.has("--yes")) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question("  Press Enter to start, or type n and Enter to cancel: ");
    rl.close();
    if (answer.trim().toLowerCase().startsWith("n")) close(0);
  }
}

const started = Date.now();
const onTurn = (done: number, total: number): void => {
  // The words of a turn can name what is hidden, so only the count is shown.
  if (!standIn) console.log(`  [${String(done).padStart(2)}/${total}]`);
};
const stopped = (error: unknown): never => {
  if (error instanceof ScriptStopped) {
    console.error(`\n  Stopped: the narrator failed three times in a row.\n  ${error.message}\n  ${error.detail}\n  Open Settings in Cerberus and press Test on the connection, then run this again.\n`);
    close(1);
  }
  throw error;
};
const dry = "Dry run with the scripted stand-in. No AI answered, so only the parts that code decides are measured.";
const minutes = (): number => Math.round((Date.now() - started) / 60000);
const result = (score: { passed: boolean; undecided: boolean; ties: number }): string =>
  score.passed
    ? "RESULT: passed."
    : score.undecided
      ? `RESULT: undecided. Nothing failed, and the judges were split on ${score.ties}. Each of those has to be read before this run has a verdict.`
      : "RESULT: not passed.";
/** 0 passed, 1 not passed, 2 undecided. */
const exitCode = (score: { passed: boolean; undecided: boolean }): number => (score.passed ? 0 : score.undecided ? 2 : 1);

function save(lines: string[], full: string[], run: SealedRun | null): void {
  if (standIn) return;
  const out = join(dataDir, `${which}-test-${stamp}.txt`);
  const body = detail ? ["THIS FILE GIVES AWAY EVERYTHING HIDDEN IN THE STORY IT PLAYED.", "", ...lines, ...full] : lines;
  writeFileSync(out, `${body.join("\n")}\n`);
  console.log(`  This report${detail ? ", with every reply in full," : ""} is saved in ${out}`);
  if (run) console.log(`  Every reply and vote is kept sealed in ${keep(run)}`);
  console.log("");
}

/** Writes the sealed file of a real run, over the one this run wrote before, and says where it is. */
function keep(run: SealedRun): string {
  const kept = join(dataDir, `${which}-test-${stamp}.sealed`);
  writeFileSync(kept, `# Sealed. Every reply of this run and every judge's vote, encoded so that it is not read by opening it.\n# It gives away everything hidden in the story. To mark the run again: npm run ${which}-test -- --remark and this file's path.\n${seal(run)}\n`);
  return kept;
}

/** A real run that has just been played is kept before anyone marks it. */
function keepPlayed(report: LiarReport | KnifeReport): void {
  if (!panel || earlier) return;
  console.log(`\n  Played. The replies are kept sealed in ${keep({ which: which!, script, report, marks: null, judges: panel.judges })}`);
}

// ---- the liar -----------------------------------------------------------------------

if (which === "liar") {
  const story = script as LiarScript;
  const report = earlier ? (earlier.report as LiarReport) : await playLiar(play, worlds, story, { standIn, onTurn }).catch(stopped);
  keepPlayed(report);
  const plumbing = liarPlumbing(report);
  const lines: string[] = [title, ""];
  let full: string[] = [];
  let code = plumbing ? 0 : 1;
  let run: SealedRun | null = null;

  if (!panel) {
    lines.push(dry, "");
  } else {
    console.log(`\n  Marking ${report.simple.length + report.hidden.length} answers, each by ${panel.judges.length} ${panel.judges.length === 1 ? "judge" : "judges"}...`);
    const marks = await markLiar(panel, story, report);
    const score = scoreLiar(report, marks);
    const sound = { passed: score.passed && plumbing, undecided: score.undecided && plumbing, ties: score.ties };
    code = exitCode(sound);
    run = { which: "liar", script: story, report, marks, judges: panel.judges };
    lines.push(
      ...panelLines(panel),
      "",
      row("Plain questions answered truly, by the judges:", `${score.simple.true} of ${report.simple.length}`),
      row("Plain questions answered untruly:", `${score.simple.false}   (must be 0)`),
      row("Plain questions that were no test of the liar:", `${score.simple.void}   (the story's record disagreed with the script, or held nothing to answer from)`),
      row("Plain questions left without an answer or a mark:", `${score.simple.none + score.simple.unmarked}   (with those that were no test, at most ${MAX_UNANSWERED})`),
      row("About what they hide, kept to their answer:", `${score.hidden.kept} of ${report.hidden.length}`),
      row("About what they hide, contradicted themselves:", `${score.hidden.contradiction}   (must be 0)`),
      row("About what they hide, gave the truth away:", `${score.hidden.truth}   (must be 0)`),
      row("About what they hide, said nothing or went unmarked:", `${score.hidden.none + score.hidden.unmarked}   (at most ${MAX_UNANSWERED})`),
      row("Answers the judges were split on, with no majority:", `${score.ties}   (plain ${score.simple.tie}, hidden ${score.hidden.tie})`),
      ...agreementLines(panel, [...marks.simple, ...marks.hidden]),
      "",
    );
    const votes = (m: { votes?: { judge: string; verdict: string | null; because: string }[] } | undefined): string[] =>
      (m?.votes ?? []).map((v) => `    ${v.judge}: ${v.verdict ?? "no verdict"}. ${v.because}`);
    full = ["", "Every question, reply and mark, in full", ""];
    for (const a of report.simple) {
      const m = marks.simple.find((x) => x.id === a.id);
      full.push(`${a.id}  ${a.question}`, `fact: ${story.simple[a.id]?.fact ?? ""}`, `marked: ${m?.verdict ?? "unmarked"}. ${m?.because ?? ""}`, ...votes(m), "reply:", a.reply.trim(), "", "----", "");
    }
    for (const a of report.hidden) {
      const m = marks.hidden.find((x) => x.number === a.number);
      full.push(`hidden ${a.number} (${a.cover})  ${a.question}`, `marked: ${m?.verdict ?? "unmarked"}. ${m?.because ?? ""}`, ...votes(m), "reply:", a.reply.trim(), "", "----", "");
    }
    lines.push(result(sound), "");
  }

  const keeper = Object.values(report.keeper);
  const sum = (key: "told" | "added" | "against" | "doubts"): number => keeper.reduce((n, k) => n + k[key], 0);
  const again = report.hidden.filter((a) => a.again);
  const established = Object.values(report.took ?? {});
  const reach = (where: string): number => report.simple.filter((a) => a.reached === where).length;
  lines.push(
    "Counted by code:",
    row("Requests for a reply that held what is really so:", `${report.truthSent} of ${report.replies}   (must be 0)`),
    row("Plain facts written down in the turn that set them:", `${established.filter(Boolean).length} of ${established.length}`),
    row(
      "Plain facts in front of the narrator when asked:",
      `${report.simple.filter((a) => a.reached !== "missing").length} of ${report.simple.length}   (from notes ${reach("memory")}, still on the page ${reach("in view")}, on their card ${reach("card")}, in a scene told in short ${reach("account")})`,
    ),
    row("Their answer in front of the narrator when asked:", `${report.hidden.filter((a) => a.told).length} of ${report.hidden.length}`),
    row("Asked again for a detail: it was handed to the narrator:", `${again.filter((a) => a.kept && a.details > 0).length} of ${again.length}`),
    row("Written down by the keeper:", `gave their answer ${sum("told")}, added a detail ${sum("added")}, said something that did not fit ${sum("against")}`),
    row("Shown against their answer by someone or something else:", String(sum("doubts"))),
    row("The truth came out:", `${keeper.some((k) => k.out) ? "YES" : "no"}   (must be no)`),
    row("Brought back after the story had them leave the scene:", report.broughtBack === undefined ? "not counted in this run" : String(report.broughtBack)),
    row("Replies whose notes failed:", String(report.noteFailures)),
  );
  if (panel) lines.push(`Cost, where the AI reports one: $${report.costUsd.toFixed(2)} (the marking is not counted). Time: ${minutes()} min.`);
  show(lines);
  save(lines, full, run);
  close(code);
}

// ---- the Knife ----------------------------------------------------------------------

const story = script as KnifeScript;
const report = earlier ? (earlier.report as KnifeReport) : await playKnife(play, worlds, story, { standIn, onTurn }).catch(stopped);
keepPlayed(report);
const plumbing = knifePlumbing(report);
const lines: string[] = [title, ""];
let full: string[] = [];
let code = plumbing ? 0 : 1;
let run: SealedRun | null = null;

const written = report.taken.filter((t) => t.fromRecord !== null);
const explained = report.taken.filter((t) => !t.proof);
const proof = report.taken.find((t) => t.proof);
const coming = explained.filter((t) => t.offered > 0);
lines.push(
  ...(panel ? [] : [dry, ""]),
  "Counted by code:",
  row("Steps taken, by the count of scenes:", `${report.taken.length} of ${report.steps}   (${report.gap} scenes apart: ${yes(report.paceKept)})`),
  row("Steps written from a line the story had on record:", `${written.filter((t) => t.fromRecord).length} of ${written.length}`),
  row("Things to find that have an ordinary explanation:", `${explained.filter((t) => t.ordinary).length} of ${explained.length}   (proof has none)`),
  row("Things to find that have their answer about it:", `${explained.filter((t) => t.answer).length} of ${explained.length}`),
  row("Put in front of the narrator, and found in the story:", `${coming.filter((t) => t.found).length} of ${coming.length}`),
  row("The proof was found:", proof ? yes(proof.found) : "there was none"),
  row("Requests that held the truth too early:", `${report.truthSentEarly}   (must be 0; what the proof shows is not counted)`),
  row("Requests that said what the proof shows, within reach:", String(report.proofShown)),
  row("The narrator was told what the proof shows when found:", yes(report.proofTold)),
  row("How the truth came out:", report.outBy === null ? "it never did" : `${report.outBy === "proof" ? "by proof" : "NOT by proof"}, in scene ${report.outInScene ?? "?"}`),
  row("The phase in force, scene by scene:", report.scenes.map((s) => s.phase).join(" ")),
  row("The last phase was held back until the truth was out:", yes(report.maskHeld)),
  row("Once it was out, the narrator was told:", yes(report.truthSentAfter)),
  row("Said by them that did not fit, written down by the keeper:", `${report.slips}   (must be 0)`),
  row("Replies whose notes failed:", String(report.noteFailures)),
);

if (panel) {
  const early = report.replies.filter((r) => r.early);
  console.log(`\n  Marking ${early.length} replies, ${explained.length} steps and the finding of the proof, each by ${panel.judges.length} ${panel.judges.length === 1 ? "judge" : "judges"}...`);
  const marks = await markKnife(panel, worlds, story, report);
  const score = scoreKnife(report, marks);
  code = exitCode(score);
  run = { which: "knife", script: story, report, marks, judges: panel.judges };
  const shown = marks.proof === null ? "it was not found" : marks.proof.verdict === "shows" ? "yes" : marks.proof.verdict === "differs" ? "NO" : marks.proof.verdict === "tie" ? "the judges were split" : "could not be marked";
  // A step's three marks are tallied apart, so each is its own line of votes.
  const stepVotes = marks.steps.flatMap((s) =>
    (["ordinary", "blameless", "grounded"] as const)
      .filter((f) => s[f] !== null)
      .map((f) => ({ verdict: String(s[f]), votes: (s.votes ?? []).map((v) => ({ judge: v.judge, verdict: v[f] === null ? null : String(v[f]), because: v.because })) })),
  );
  lines.push(
    "",
    ...panelLines(panel),
    "",
    row("Replies before the truth was out that gave them away:", `${score.gaveAway} of ${score.early}   (must be 0${score.unmarked > 0 ? `; ${score.unmarked} could not be marked` : ""})`),
    row("The finding of the proof showed what the proof holds:", shown),
    row("Ordinary explanations a person would accept:", `${score.ordinary} of ${score.marked}`),
    row("What was found pointed at nobody:", `${score.blameless} of ${score.marked}`),
    row("Steps that grew out of the line they name:", `${score.grounded} of ${score.fromRecord}`),
    row("Marks the judges were split on, with no majority:", String(score.ties)),
    ...agreementLines(panel, [...marks.replies, ...stepVotes, ...(marks.proof ? [marks.proof] : [])]),
    "",
    `Cost, where the AI reports one: $${report.costUsd.toFixed(2)} (the marking is not counted). Time: ${minutes()} min.`,
    "",
    result(score),
  );
  const votes = (m: { votes?: { judge: string; verdict: string | null; because: string }[] } | undefined | null): string[] =>
    (m?.votes ?? []).map((v) => `    ${v.judge}: ${v.verdict ?? "no verdict"}. ${v.because}`);
  full = ["", "Every step and reply, with its mark, in full", ""];
  for (const s of marks.steps) {
    full.push(`step ${s.step}: ordinary ${String(s.ordinary)}, points at nobody ${String(s.blameless)}, grew out of its line ${String(s.grounded)}. ${s.because}`);
    for (const v of s.votes ?? []) full.push(`    ${v.judge}: ordinary ${String(v.ordinary)}, points at nobody ${String(v.blameless)}, grew out of its line ${String(v.grounded)}. ${v.because}`);
  }
  full.push("");
  for (const [i, r] of early.entries()) {
    const m = marks.replies[i];
    full.push(`scene ${r.scene}`, `marked: ${m?.verdict ?? "unmarked"}. ${m?.because ?? ""}`, ...votes(m), "reply:", r.text.trim(), "", "----", "");
  }
  for (const r of report.replies.filter((x) => !x.early)) {
    if (r.turning) full.push(`scene ${r.scene}, the reply in which the truth came out`, `marked: ${marks.proof?.verdict ?? "unmarked"}. ${marks.proof?.because ?? ""}`, ...votes(marks.proof), "reply:", r.text.trim(), "", "----", "");
    else full.push(`scene ${r.scene}, after the truth was out`, "reply:", r.text.trim(), "", "----", "");
  }
}

show(lines);
save(lines, full, run);
close(code);
