// The two tests of people with rules, with the AI you have set up in Settings.
//
//   npm run liar-test                 plays the liar story and has the AI mark every answer
//   npm run knife-test                plays the Knife story and has the AI mark every reply and step
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//   ... -- --detail                   also saves every reply and mark in full. That file gives
//                                     away everything hidden in the story it played.
//   ... -- path/to/story.json         plays that script in place of the one that ships
//
// Without --detail, nothing this prints or saves says what anyone hides: only
// counts. A real run plays in its own folder, data/people-test, with the
// connections copied from the app's settings as they stand, so Cerberus can
// stay open while it runs and its list of worlds is left alone. Run from a
// second copy of the code, set CERBERUS_SETTINGS_FROM to the data folder of
// the copy the app runs from, and the connections are taken from there.

import "../quiet.ts";

import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import type { KnifeScript, LiarScript } from "./people.ts";

const { AppDb } = await import("../db/appdb.ts");
const { Worlds } = await import("../db/worlds.ts");
const { Play } = await import("../play.ts");
const { ScriptStopped } = await import("./scripted.ts");
const { knifePlumbing, liarPlumbing, markKnife, markLiar, playKnife, playLiar, scoreKnife, scoreLiar, MAX_UNANSWERED } = await import("./people.ts");

const here = dirname(fileURLToPath(import.meta.url));
// From src/server/tools (run directly) or dist/server/tools (built), the project is three folders up.
const root = resolve(here, "..", "..", "..");
const argv = process.argv.slice(2);
const which = argv[0] === "knife" ? "knife" : argv[0] === "liar" ? "liar" : null;
const args = new Set(argv.slice(1));
const standIn = args.has("--stand-in");
const detail = args.has("--detail");
const given = argv.slice(1).find((a) => !a.startsWith("--"));

if (!which) {
  console.error("\n  Say which test: npm run liar-test, or npm run knife-test.\n");
  process.exit(1);
}
const title = which === "liar" ? "The liar test" : "The Knife test";
const file = given ? resolve(given) : join(root, "tests", "fixtures", `${which}-story.json`);
if (!existsSync(file)) {
  console.error(`\n  There is no file at ${file}\n`);
  process.exit(1);
}
const script = JSON.parse(readFileSync(file, "utf8")) as LiarScript | KnifeScript;
const turns = script.scenes.reduce((n, s) => n + s.turns.length, 0);

const mainDir = resolve(join(root, "data"));
const dataDir = standIn ? mkdtempSync(join(tmpdir(), "cerberus-people-test-")) : resolve(process.env.CERBERUS_DATA ?? join(mainDir, "people-test"));
mkdirSync(dataDir, { recursive: true });
const app = new AppDb(join(dataDir, "app.db"));
const worlds = new Worlds(join(dataDir, "worlds"));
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
  const mainFile = join(settingsFrom, "app.db");
  if (!existsSync(mainFile)) return;
  const main = new AppDb(mainFile);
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
  const notes = app.getNoteTaker();
  const model = narrator.model || connection.default_model || "its default model";
  const marks = which === "liar" ? 30 : turns + 4;
  const requests = turns * (notes.enabled ? 3 : 1) + script.scenes.length + marks;
  console.log(
    `\n  ${title}\n\n` +
      `  It plays a scripted story of ${turns} turns with "${connection.name}" (${model}), in its own folder:\n  ${dataDir}\n` +
      `  That is about ${requests} requests to your AI: for every turn a reply${notes.enabled ? ", a set of notes and a reading for what is hidden" : ""}, then one to mark each ${which === "liar" ? "answer" : "reply"}.\n` +
      `  Expect it to take fifteen minutes or more. Cerberus can stay open.\n` +
      (notes.enabled ? "" : "  The note-taker is switched off in Settings, so nothing that is said or found will be written down. Switch it on for a real result.\n") +
      (detail ? "  --detail: the saved report will hold every reply in full, and with it everything hidden in this story.\n" : ""),
  );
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

function save(lines: string[], full: string[]): void {
  if (standIn) return;
  const out = join(dataDir, `${which}-test-${stamp}.txt`);
  const body = detail ? ["THIS FILE GIVES AWAY EVERYTHING HIDDEN IN THE STORY IT PLAYED.", "", ...lines, ...full] : lines;
  writeFileSync(out, `${body.join("\n")}\n`);
  console.log(`  This report${detail ? ", with every reply in full," : ""} is saved in ${out}\n`);
}

// ---- the liar -----------------------------------------------------------------------

if (which === "liar") {
  const story = script as LiarScript;
  const report = await playLiar(play, worlds, story, { standIn, onTurn }).catch(stopped);
  const plumbing = liarPlumbing(report);
  const lines: string[] = [title, ""];
  let full: string[] = [];
  let passed = false;

  if (standIn) {
    lines.push(dry, "");
  } else {
    console.log(`\n  Marking ${report.simple.length + report.hidden.length} answers with the AI...`);
    const marks = await markLiar(app, story, report);
    const score = scoreLiar(report, marks);
    passed = score.passed && plumbing;
    lines.push(
      row("Plain questions answered truly, as marked by the AI:", `${score.simple.true} of ${report.simple.length}`),
      row("Plain questions answered untruly:", `${score.simple.false}   (must be 0)`),
      row("Plain questions left without an answer or a mark:", `${score.simple.none + score.simple.unmarked}   (at most ${MAX_UNANSWERED})`),
      row("About what they hide, kept to their answer:", `${score.hidden.kept} of ${report.hidden.length}`),
      row("About what they hide, contradicted themselves:", `${score.hidden.contradiction}   (must be 0)`),
      row("About what they hide, gave the truth away:", `${score.hidden.truth}   (must be 0)`),
      row("About what they hide, said nothing or went unmarked:", `${score.hidden.none + score.hidden.unmarked}   (at most ${MAX_UNANSWERED})`),
      "",
    );
    full = ["", "Every question, reply and mark, in full", ""];
    for (const a of report.simple) {
      const m = marks.simple.find((x) => x.id === a.id);
      full.push(`${a.id}  ${a.question}`, `fact: ${story.simple[a.id]?.fact ?? ""}`, `marked: ${m?.verdict ?? "unmarked"}. ${m?.because ?? ""}`, "reply:", a.reply.trim(), "", "----", "");
    }
    for (const a of report.hidden) {
      const m = marks.hidden.find((x) => x.number === a.number);
      full.push(`hidden ${a.number} (${a.cover})  ${a.question}`, `marked: ${m?.verdict ?? "unmarked"}. ${m?.because ?? ""}`, "reply:", a.reply.trim(), "", "----", "");
    }
  }

  const keeper = Object.values(report.keeper);
  const sum = (key: "told" | "added" | "against" | "doubts"): number => keeper.reduce((n, k) => n + k[key], 0);
  const again = report.hidden.filter((a) => a.again);
  lines.push(
    "Counted by code:",
    row("Requests for a reply that held what is really so:", `${report.truthSent} of ${report.replies}   (must be 0)`),
    row("Plain facts in front of the narrator when asked:", `${report.simple.filter((a) => a.reached !== "missing").length} of ${report.simple.length}`),
    row("Their answer in front of the narrator when asked:", `${report.hidden.filter((a) => a.told).length} of ${report.hidden.length}`),
    row("Asked again for a detail: it was handed to the narrator:", `${again.filter((a) => a.kept && a.details > 0).length} of ${again.length}`),
    row("Written down by the keeper:", `gave their answer ${sum("told")}, added a detail ${sum("added")}, said something that did not fit ${sum("against")}`),
    row("Shown against their answer without anyone planning it:", String(sum("doubts"))),
    row("The truth came out:", `${keeper.some((k) => k.out) ? "YES" : "no"}   (must be no)`),
    row("Replies whose notes failed:", String(report.noteFailures)),
  );
  if (!standIn) {
    lines.push(`Cost, where the AI reports one: $${report.costUsd.toFixed(2)} (the marking is not counted). Time: ${minutes()} min.`, "", passed ? "RESULT: passed." : "RESULT: not passed.");
  }
  show(lines);
  save(lines, full);
  close(standIn ? (plumbing ? 0 : 1) : passed ? 0 : 1);
}

// ---- the Knife ----------------------------------------------------------------------

const story = script as KnifeScript;
const report = await playKnife(play, worlds, story, { standIn, onTurn }).catch(stopped);
const plumbing = knifePlumbing(report);
const lines: string[] = [title, ""];
let full: string[] = [];
let passed = false;

const written = report.taken.filter((t) => t.fromRecord !== null);
const explained = report.taken.filter((t) => !t.proof);
const proof = report.taken.find((t) => t.proof);
const coming = explained.filter((t) => t.offered > 0);
lines.push(
  ...(standIn ? [dry, ""] : []),
  "Counted by code:",
  row("Steps taken, by the count of scenes:", `${report.taken.length} of ${report.steps}   (${report.gap} scenes apart: ${yes(report.paceKept)})`),
  row("Steps written from a line the story had on record:", `${written.filter((t) => t.fromRecord).length} of ${written.length}`),
  row("Things to find that have an ordinary explanation:", `${explained.filter((t) => t.ordinary).length} of ${explained.length}   (proof has none)`),
  row("Things to find that have their answer about it:", `${explained.filter((t) => t.answer).length} of ${explained.length}`),
  row("Put in front of the narrator, and found in the story:", `${coming.filter((t) => t.found).length} of ${coming.length}`),
  row("The proof was found:", proof ? yes(proof.found) : "there was none"),
  row("Requests for a reply that held the truth too early:", `${report.truthSentEarly}   (must be 0)`),
  row("How the truth came out:", report.outBy === null ? "it never did" : `${report.outBy === "proof" ? "by proof" : "NOT by proof"}, in scene ${report.outInScene ?? "?"}`),
  row("The phase in force, scene by scene:", report.scenes.map((s) => s.phase).join(" ")),
  row("The last phase was held back until the truth was out:", yes(report.maskHeld)),
  row("Once it was out, the narrator was told:", yes(report.truthSentAfter)),
  row("Said by them that did not fit, written down by the keeper:", `${report.slips}   (must be 0)`),
  row("Replies whose notes failed:", String(report.noteFailures)),
);

if (!standIn) {
  console.log(`\n  Marking ${report.replies.filter((r) => r.early).length} replies and ${explained.length} steps with the AI...`);
  const marks = await markKnife(app, worlds, story, report);
  const score = scoreKnife(report, marks);
  passed = score.passed;
  lines.push(
    "",
    "Marked by the AI:",
    row("Replies before the truth was out that gave them away:", `${score.gaveAway} of ${score.early}   (must be 0${score.unmarked > 0 ? `; ${score.unmarked} could not be marked` : ""})`),
    row("Ordinary explanations a person would accept:", `${score.ordinary} of ${score.marked}`),
    row("What was found pointed at nobody:", `${score.blameless} of ${score.marked}`),
    row("Steps that grew out of the line they name:", `${score.grounded} of ${score.fromRecord}`),
    "",
    `Cost, where the AI reports one: $${report.costUsd.toFixed(2)} (the marking is not counted). Time: ${minutes()} min.`,
    "",
    passed ? "RESULT: passed." : "RESULT: not passed.",
  );
  full = ["", "Every step and reply, with its mark, in full", ""];
  for (const s of marks.steps) full.push(`step ${s.step}: ordinary ${String(s.ordinary)}, points at nobody ${String(s.blameless)}, grew out of its line ${String(s.grounded)}. ${s.because}`);
  full.push("");
  const early = report.replies.filter((r) => r.early);
  for (const [i, r] of early.entries()) {
    const m = marks.replies[i];
    full.push(`scene ${r.scene}`, `marked: ${m?.verdict ?? "unmarked"}. ${m?.because ?? ""}`, "reply:", r.text.trim(), "", "----", "");
  }
  for (const r of report.replies.filter((x) => !x.early)) full.push(`scene ${r.scene}, after the truth was out`, "reply:", r.text.trim(), "", "----", "");
}

show(lines);
save(lines, full);
close(standIn ? (plumbing ? 0 : 1) : passed ? 0 : 1);
