// The two tests of the two heads, with the AI you have set up in Settings.
//
//   npm run heads-test                asks a head for an idea 20 times with material and 20 times
//                                     with a blank page, and counts how often each side repeats itself
//   npm run blind-replay              plays one calm scene twice, with the heads awake and asleep,
//                                     and saves both on one page to read and choose between
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//   ... -- --detail                   heads-test only: also saves every idea and how it was sorted
//   ... -- path/to/story.json         uses that script in place of the one that ships
//
// A real run plays in its own folder, data/heads-test, with the connections
// copied from the app's settings as they stand, so Cerberus can stay open
// while it runs and its list of worlds is left alone. Run from a second copy
// of the code, set CERBERUS_SETTINGS_FROM to the data folder of the copy the
// app runs from, and the connections are taken from there.
//
// The blind replay prints counts only. Which telling had the heads awake is
// on the page it saves, and the page keeps it until a choice has been made.

import "../quiet.ts";

import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import type { HeadsScript } from "./headtest.ts";

const { AppDb } = await import("../db/appdb.ts");
const { withSettingsOf } = await import("../db/settingsgraph.ts");
const { Worlds } = await import("../db/worlds.ts");
const { Play } = await import("../play.ts");
const { setHeadsChat } = await import("../rules/headschat.ts");
const { panelFor, panelLines } = await import("./judges.ts");
const { ScriptStopped } = await import("./scripted.ts");
const { askBoth, blindPage, playBlind, realDice, replayCounts, scoreCount, sortByWords, sortIdeas, MIN_IDEAS } = await import("./headtest.ts");

const here = dirname(fileURLToPath(import.meta.url));
// From src/server/tools (run directly) or dist/server/tools (built), the project is three folders up.
const root = resolve(here, "..", "..", "..");
const argv = process.argv.slice(2);
const which = argv[0] === "count" ? "count" : argv[0] === "replay" ? "replay" : null;
const args = new Set(argv.slice(1));
const standIn = args.has("--stand-in");
const detail = args.has("--detail");
const given = argv.slice(1).find((a) => !a.startsWith("--"));

if (!which) {
  console.error("\n  Say which test: npm run heads-test, or npm run blind-replay.\n");
  process.exit(1);
}
const title = which === "count" ? "The heads test: does material repeat less than a blank page?" : "The blind replay";
const file = given ? resolve(given) : join(root, "tests", "fixtures", "heads-story.json");
if (!existsSync(file)) {
  console.error(`\n  There is no file at ${file}\n`);
  process.exit(1);
}
const script = JSON.parse(readFileSync(file, "utf8")) as HeadsScript;
const turns = script.scenes.reduce((n, s) => n + s.turns.length, 0);
/** How many times each side of the count test is asked, and how many times the ideas are sorted. */
const ASKS = 20;
const SORTINGS = 3;

const mainDir = resolve(join(root, "data"));
const dataDir = standIn ? mkdtempSync(join(tmpdir(), "cerberus-heads-test-")) : resolve(process.env.CERBERUS_DATA ?? join(mainDir, "heads-test"));
mkdirSync(dataDir, { recursive: true });
const app = new AppDb(dataDir);
const worlds = new Worlds(join(dataDir, "graph"));
const play = new Play(app);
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
    for (const head of ["evil", "chaos"] as const) {
      const own = main.getHead(head);
      app.setHead(head, { ...own, connectionId: here(own.connectionId) });
    }
  } finally {
    main.db.close();
  }
}

// What the two of them say beside the story is not what this test counts.
setHeadsChat(app, { on: false });

if (standIn) {
  process.env.CERBERUS_STANDIN_DELAY_MS = "0";
  const made = app.createConnection({ name: "Stand-in", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false });
  app.setNarrator({ ...app.getNarrator(), connectionId: made.id });
} else {
  borrowSettings();
  // Both heads think in this test, whatever the switch in Settings says: the test is about them.
  for (const head of ["evil", "chaos"] as const) app.setHead(head, { ...app.getHead(head), enabled: true });
  const narrator = app.getNarrator();
  const connection = narrator.connectionId === null ? undefined : app.getConnection(narrator.connectionId);
  if (!connection) {
    console.error("\n  No AI is set up for the narrator yet.\n  Start Cerberus, open Settings, add a connection and press Test. Then run this again.\n");
    close(1);
  }
  const notes = app.getNoteTaker();
  if (which === "replay" && !notes.enabled) {
    console.error("\n  The note-taker is switched off in Settings, and the heads go by its reading of every reply.\n  Switch it on, then run this again.\n");
    close(1);
  }
  const model = narrator.model || connection.default_model || "its default model";
  // The story's opening is a reply too, with its notes and its reading, in both tests.
  const requests = which === "count" ? ASKS * 2 + SORTINGS * 4 + 3 : (turns + 1) * 2 * 3 + 4;
  console.log(
    `\n  ${title}\n\n` +
      (which === "count"
        ? `  It asks a head for an idea ${ASKS * 2} times about the same calm scene with "${connection.name}" (${model}):\n` +
          `  ${ASKS} times with ${script.knives.length} Knives, ${script.cards.length} chance cards and ${script.facts.length} notes to draw from, and ${ASKS} times with a blank page.\n` +
          `  Then every judge sorts all the ideas ${SORTINGS} times over. That is about ${requests} requests to your AI.\n` +
          `  Expect ten minutes or so.\n`
        : `  It plays a scripted scene of ${turns} turns twice with "${connection.name}" (${model}), with the heads awake and asleep.\n` +
          `  That is about ${requests} requests to your AI: for every turn a reply, a set of notes and a reading for what is hidden, and a few for the heads.\n` +
          `  Expect about twenty minutes.\n`) +
      `  It works in its own folder:\n  ${dataDir}\n  Cerberus can stay open.\n` +
      (detail && which === "count" ? "  --detail: the saved report will hold every idea in full.\n" : ""),
  );
  if (!args.has("--yes")) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question("  Press Enter to start, or type n and Enter to cancel: ");
    rl.close();
    if (answer.trim().toLowerCase().startsWith("n")) close(0);
  }
}

const started = Date.now();
const minutes = (): number => Math.round((Date.now() - started) / 60000);
const progress = (done: number, total: number): void => {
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
const cost = (): string => `$${app.getSetting<number>("cost.total", 0).toFixed(2)}`;

// ---- the count test -----------------------------------------------------------------

if (which === "count") {
  const run = await askBoth(play, worlds, script, { asks: ASKS, dice: realDice, onAsk: progress });
  const sortings: (number[][] | null)[] = [];
  /** Who sorted, for the report. */
  const judged: string[] = [];
  if (standIn) {
    sortings.push(sortByWords(run.ideas));
  } else {
    // Every judge sorts the whole list alone, from a fresh shuffle each time, and the middle of all their sortings counts.
    const panel = await panelFor(app);
    judged.push(...panelLines(panel), "");
    console.log(`\n  Sorting ${run.ideas.length} ideas, ${SORTINGS} times by each of ${panel.judges.length} ${panel.judges.length === 1 ? "judge" : "judges"}...`);
    for (let i = 0; i < SORTINGS; i++) for (const judge of panel.each) sortings.push(await sortIdeas(judge.ask, run.ideas, realDice));
  }
  const score = scoreCount(run, sortings);
  const each = (side: "material" | "blank"): string => score.readings.map((r) => r[side]).join(", ") || "none could be read";
  const lines = [
    title,
    "",
    ...(standIn ? [dry, "The stand-in cannot read, so only ideas that are word for word the same count as one.", ""] : []),
    ...judged,
    row("To draw from:", `${run.material.knives} Knives, ${run.material.cards} chance cards, ${run.material.notes} notes`),
    row("Asks that gave an idea, with material:", `${score.ideas.material} of ${run.asks}`),
    row("Asks that gave an idea, with a blank page:", `${score.ideas.blank} of ${run.asks}`),
    row("Ideas from material that code threw out before the draw:", `${run.thrownOut.out} of ${run.thrownOut.of}`),
    "",
    row("Repeats with material, each sorting:", each("material")),
    row("Repeats with a blank page, each sorting:", each("blank")),
    row("Repeats with material, the middle sorting:", `${score.repeats.material} of ${score.ideas.material} ideas (${score.rate.material} in 100)`),
    row("Repeats with a blank page, the middle sorting:", `${score.repeats.blank} of ${score.ideas.blank} ideas (${score.rate.blank} in 100)`),
    "",
    "Counted by code:",
    row("Different pieces the ideas from material rest on:", String(score.pieces)),
    row("Kinds of thing, with material:", `${score.kinds.material} different`),
    row("Kinds of thing, with a blank page:", `${score.kinds.blank} different`),
  ];
  if (!standIn) {
    lines.push(
      "",
      `Cost, where the AI reports one: ${cost()} (the sorting is not counted). Time: ${minutes()} min.`,
      "",
      !score.enough
        ? `RESULT: not passed. Too few asks gave an idea, or no sorting could be read. It takes ${Math.ceil(ASKS * MIN_IDEAS)} ideas a side.`
        : score.passed
          ? "RESULT: passed. Material repeated itself less often than a blank page."
          : "RESULT: not passed. Material did not repeat itself less often than a blank page.",
    );
  }
  show(lines);
  if (!standIn) {
    const full: string[] = [];
    if (detail) {
      const middleSorting = sortings.find((g) => g !== null) ?? [];
      full.push("", "Every idea, in full", "");
      run.ideas.forEach((idea, i) => {
        const group = middleSorting.findIndex((g) => g.includes(i));
        full.push(
          `${String(i + 1).padStart(2)}  ${idea.side === "material" ? "material" : "blank page"}, ${idea.head}${idea.luck ? ` (${idea.luck} luck)` : ""}, kind: ${idea.beat}, group ${group + 1} of the first sorting`,
          ...(idea.piece ? [`    rests on: ${idea.piece}`] : []),
          `    ${idea.text}`,
          "",
        );
      });
    }
    const out = join(dataDir, `heads-test-${stamp}.txt`);
    writeFileSync(out, `${[...lines, ...full].join("\n")}\n`);
    console.log(`  This report${detail ? ", with every idea in full," : ""} is saved in ${out}\n`);
  }
  // A dry run is right when both sides gave an idea for every ask and the blank page, which always says the same thing, was caught repeating.
  const plumbing = score.ideas.material === run.asks && score.ideas.blank === run.asks && score.repeats.blank === run.asks - 1 && score.passed;
  close(standIn ? (plumbing ? 0 : 1) : score.passed ? 0 : 1);
}

// ---- the blind replay ---------------------------------------------------------------

const pair = await playBlind(play, worlds, app, script, { standIn, dice: realDice, onTurn: progress }).catch(stopped);
const counts = replayCounts(pair);
const worth = counts.shown > 0;
const out = join(dataDir, `blind-replay-${stamp}.html`);
const lines = [
  title,
  "",
  ...(standIn ? [dry, ""] : []),
  row("Turns in each telling:", String(counts.turns)),
  row("Replies that could not be written, both tellings:", String(counts.failed)),
  row("Times a head chose something, where they were awake:", String(counts.acted)),
  row("Of those, shown in the story:", String(counts.shown)),
  row("Of those, found again in the reply by a screen:", String(counts.placed)),
];
if (!standIn) lines.push("", `Cost, where the AI reports one: ${cost()}. Time: ${minutes()} min.`);
if (worth || standIn) {
  writeFileSync(out, blindPage(pair));
  lines.push(
    "",
    worth ? "The two tellings are saved as A and B on one page:" : "Nothing a head chose reached the story. The page is saved all the same, to show that it can be:",
    out,
    ...(standIn ? [] : ["Open it in a browser, read both and choose. The page says which was which once you have chosen."]),
  );
} else {
  lines.push("", "Nothing a head chose reached the story this time, so the two tellings would compare nothing.", "No page was saved. Run it again.");
}
show(lines);
close(worth ? 0 : 1);
