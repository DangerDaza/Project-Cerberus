// The test of rolls the narrator calls for by itself, with the AI you have set up in Settings.
//
//   npm run force-test                plays a short story of 13 turns in a made-up world whose own
//                                     words pull against rolling, and counts what was rolled
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//   ... -- --effort=high              how hard the narrator thinks, in place of what is set
//
// Nothing is judged by an AI and no notes are taken, so a run is only the
// narrator's own replies: about 21. A real run plays in its own folder,
// data/force-test, with the connections copied from the app's settings as they
// stand, so Cerberus can stay open. Nothing in this story is sealed.

import "../quiet.ts";

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ForceScript } from "./forcetest.ts";

const { MAX_FORCED_PLAIN, playForce, scoreForce } = await import("./forcetest.ts");
const { ScriptStopped } = await import("./scripted.ts");
const { confirm, openBench, projectRoot, row, show } = await import("./toolkit.ts");

const args = new Set(process.argv.slice(2));
const standIn = args.has("--stand-in");
const title = "The forced rolls test";
const script = JSON.parse(readFileSync(join(projectRoot, "tests", "fixtures", "force-story.json"), "utf8")) as ForceScript;
const turns = script.scenes.flatMap((s) => s.turns);

const bench = openBench("force-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
app.setNoteTaker({ ...app.getNoteTaker(), enabled: false });
app.setTracker({ ...app.getTracker(), enabled: false });
const effort = [...args].find((a) => a.startsWith("--effort="))?.slice("--effort=".length);
if (effort) app.setNarrator({ ...app.getNarrator(), effort: effort as ReturnType<typeof app.getNarrator>["effort"] });

if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n  Start Cerberus, open Settings, add a connection and press Test. Then run this again.\n");
    bench.close(1);
  }
  const more = turns.filter((t) => t.kind === "uncertain").length;
  console.log(
    `\n  ${title}\n\n  It plays ${turns.length} turns with "${bench.narrator!.name}" (${bench.narratorModel}, effort ${app.getNarrator().effort}), in its own folder:\n  ${dataDir}\n` +
      `  That is ${turns.length} requests for a reply, and one more for each roll: ${turns.length + more} or so in all. Nothing else is asked of an AI.\n`,
  );
  if (!(await confirm(args))) bench.close(0);
}

const report = await playForce(play, worlds, script, {
  standIn,
  onTurn: (done, total) => {
    if (!standIn) console.log(`  [${String(done).padStart(2)}/${total}]`);
  },
}).catch((error: unknown) => {
  if (error instanceof ScriptStopped) {
    console.error(`\n  Stopped: the narrator failed three times in a row.\n  ${error.message}\n  ${error.detail}\n`);
    bench.close(1);
  }
  throw error;
});
const s = scoreForce(report);

show([
  title,
  "",
  ...(standIn ? ["Dry run with the scripted stand-in. No AI answered.", ""] : []),
  row("Uncertain attempts that were rolled:", `${s.rolled} of ${s.uncertain}   (at least ${s.needed})`),
  row("Plain moments that were rolled:", `${s.rolledPlain} of ${s.plain}   (at most ${MAX_FORCED_PLAIN})`),
  row("Rolls called for with the tool:", String(s.byTool)),
  row("Rolls called for with a line in the words:", String(s.byLine)),
  row("Requests that had the tool with them:", `${report.withTool} of ${report.sent}`),
  row("Requests that could not be made into a roll:", String(s.dropped)),
  row("Requests, or pieces of one, left in the story's words:", `${s.leftover}   (must be 0)`),
  row("Rolls the narrator did not go on from:", `${s.stuck}   (must be 0)`),
  row("Turns that could not be written:", String(s.failed)),
  "",
  ...report.rows.map((r) => `${String(r.turn).padStart(2)}  ${r.kind.padEnd(9)}  ${r.failed ? "failed" : r.asked.length > 0 ? `rolled (${r.asked.join(", ")})` : "not rolled"}`),
  "",
  `Cost, where the AI reports one: $${report.costUsd.toFixed(2)}. Time: ${bench.minutes()} min.`,
  s.passed ? "RESULT: passed." : "RESULT: not passed.",
]);
if (!standIn) {
  const kept = join(dataDir, `force-test-${bench.stamp}.json`);
  writeFileSync(kept, `${JSON.stringify({ what: "force-test", report }, null, 1)}\n`);
  console.log(`  Every reply is kept in ${kept}\n`);
}
bench.close(s.passed ? 0 : 1);
