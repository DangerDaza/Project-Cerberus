// The long memory test, with the AI you have set up in Settings.
//
//   npm run memory-test               plays the scripted story and scores it
//   npm run memory-test -- --yes      the same, without asking first
//   npm run memory-test -- --stand-in a free dry run with no AI, in a throwaway folder
//
// It plays an 89-turn story that plants 50 facts and later asks about each of
// them, then prints how many answers came back right. The world it plays in is
// kept, so you can open it afterwards and read what was remembered.

import "../quiet.ts";

import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import type { AskResult, StoryScript } from "./scripted.ts";

const { AppDb } = await import("../db/appdb.ts");
const { Worlds } = await import("../db/worlds.ts");
const { Play } = await import("../play.ts");
const { playScript, ScriptStopped } = await import("./scripted.ts");

const PASS_MARK = 45;
const here = dirname(fileURLToPath(import.meta.url));
// From src/server/tools (run directly) or dist/server/tools (built), the project is three folders up.
const root = resolve(here, "..", "..", "..");
const args = new Set(process.argv.slice(2));
const standIn = args.has("--stand-in");

const script = JSON.parse(readFileSync(join(root, "tests", "fixtures", "memory-story.json"), "utf8")) as StoryScript;
const turns = script.scenes.reduce((n, s) => n + s.turns.length, 0);

const dataDir = standIn ? mkdtempSync(join(tmpdir(), "cerberus-memory-test-")) : resolve(process.env.CERBERUS_DATA ?? join(root, "data"));
mkdirSync(dataDir, { recursive: true });
const app = new AppDb(join(dataDir, "app.db"));
const worlds = new Worlds(join(dataDir, "worlds"));
const play = new Play(app);

function close(code: number): never {
  play.stopAll();
  worlds.closeAll();
  app.db.close();
  process.exit(code);
}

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
  const notes = app.getNoteTaker();
  const model = narrator.model || connection.default_model || "its default model";
  console.log(
    `\n  The long memory test\n\n` +
      `  It plays a scripted story of ${turns} turns with "${connection.name}" (${model}).\n` +
      `  That is about ${turns * (notes.enabled ? 2 : 1) + script.scenes.length} requests to your AI: a reply${notes.enabled ? " and a set of notes" : ""} for every turn.\n` +
      `  Expect it to take half an hour or more. Close Cerberus first if it is running.\n` +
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
const right = report.asks.filter((a) => a.answered && !a.contradicted);
const reached = report.asks.filter((a) => a.reached !== "missing");
const contradicted = report.asks.filter((a) => a.contradicted && a.kind !== "other");
const wrong = report.asks.filter((a) => !right.includes(a));
const yes = (b: boolean): string => (b ? "yes" : "NO");
const short = (a: AskResult): string => a.reply.replace(/\s+/g, " ").trim().slice(0, 260);

const lines: string[] = [];
lines.push("The long memory test", "");
if (standIn) {
  lines.push("Dry run with the scripted stand-in. No AI answered, so only the parts that code decides are measured.", "");
} else {
  lines.push(`Answered right:                 ${right.length} of ${report.asks.length}   (pass mark ${PASS_MARK})`);
  lines.push(`Deaths or dates contradicted:   ${contradicted.length}   (must be 0)`);
}
lines.push(`In front of the narrator:       ${reached.length} of ${report.asks.length}   (${report.asks.filter((a) => a.reached === "memory").length} recalled from notes)`);
lines.push(`Notes on record:                ${report.notesOnRecord}`);
lines.push(`Notes with a quote not in the message: ${report.badQuotes.length}   (must be 0)`);
lines.push(`Replies whose notes failed:     ${report.noteFailures}`);
for (const [id, ended] of Object.entries(report.replacedEnded)) {
  lines.push(`Replaced fact marked as ended (${script.facts[id]?.plant ?? id}): ${yes(ended)}`);
}
if (report.undo) {
  const back = report.undo.endingBack === null ? "not checked, the old fact was never ended" : yes(report.undo.endingBack);
  lines.push(`Undo took the notes back: ${yes(report.undo.notesGone)}. Gave back what they had ended: ${back}. Notes returned on resend: ${yes(report.undo.restored)}.`);
}
if (!standIn) {
  lines.push(`Cost, where the AI reports one: $${report.costUsd.toFixed(2)}. Time: ${minutes} min.`);
  const passed = right.length >= PASS_MARK && contradicted.length === 0 && report.badQuotes.length === 0;
  lines.push("", passed ? "RESULT: passed." : "RESULT: not passed.");
  if (wrong.length > 0) {
    lines.push(
      "",
      "Answers marked wrong. The marking only looks for expected words, so read these before trusting it:",
      "a reply that answers in other words is marked wrong, and one that only repeats the question can be marked right.",
    );
    for (const a of wrong) {
      const why = a.failed ? "the reply failed" : a.contradicted ? `it says "${a.contradicted}"` : a.reached === "missing" ? "the fact was not in front of the narrator" : "expected words not found";
      lines.push("", `${a.id}  ${a.question}`, `    expected: ${script.facts[a.id]?.plant ?? ""}`, `    why: ${why}`, `    reply: ${short(a)}`);
    }
  }
}
const missing = report.asks.filter((a) => a.reached === "missing");
if (missing.length > 0) {
  lines.push("", "Not in front of the narrator when asked:");
  for (const a of missing) lines.push(`  ${a.id}  ${script.facts[a.id]?.plant ?? ""}`);
}

console.log(`\n${lines.map((l) => `  ${l}`).join("\n")}\n`);
if (!standIn) {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-");
  const file = join(dataDir, `memory-test-${stamp}.txt`);
  writeFileSync(file, `${lines.join("\n")}\n`);
  console.log(`  This report is saved in ${file}\n  The world it played in is "${script.world.name}". Open it in Cerberus to read its memory.\n`);
}
close(standIn ? (missing.length <= 2 && report.badQuotes.length === 0 ? 0 : 1) : right.length >= PASS_MARK && contradicted.length === 0 ? 0 : 1);
