// The drawn messages test, with the AI you have set up in Settings.
//
//   npm run drawn-test                 tells one short story twice, in which messages, a letter, a note and a
//                                      sign are read, and counts whether the narrator marked each for the page
//   ... -- --runs 3                    that many tellings, in place of 2
//   ... -- --stand-in                  a free dry run with no AI, in a throwaway folder
//   ... -- --yes                       without asking first
//
// It prints counts only. Every telling is saved in the folder it plays in.

import "../quiet.ts";

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DrawnScript } from "./drawntest.ts";
import type { Telling } from "./presettest.ts";

const { BUILTIN_PRESETS } = await import("../../shared/presets.ts");
const { addDrawn, countDrawn } = await import("./drawntest.ts");
const { tell } = await import("./presettest.ts");
const { ScriptStopped } = await import("./scripted.ts");
const { confirm, openBench, projectRoot, row, show } = await import("./toolkit.ts");

const argv = process.argv.slice(2);
const args = new Set(argv);
const standIn = args.has("--stand-in");
const given = argv.indexOf("--runs") >= 0 ? Number(argv[argv.indexOf("--runs") + 1]) : 2;
const runs = Math.max(1, Math.min(6, Math.floor(given) || 2));
const title = "The drawn messages test";

const script = JSON.parse(readFileSync(join(projectRoot, "tests", "fixtures", "drawn-story.json"), "utf8")) as DrawnScript;
const wants = script.scenes.flatMap((s) => s.wants);
const each = wants.length;

const bench = openBench("drawn-test", { standIn, heads: false });
const { play, worlds, dataDir } = bench;
const shipped = BUILTIN_PRESETS[0]!;

if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n  Start Cerberus, open Settings, add a connection and press Test. Then run this again.\n");
    bench.close(1);
  }
  console.log(
    `\n  ${title}\n\n` +
      `  It tells one short story ${runs} times with "${bench.narrator!.name}" (${bench.narratorModel}), written the way "${shipped.name}" asks.\n` +
      `  ${each + 1} replies a telling, ${runs * (each + 1)} in all; with Cerberus's notes, about ${runs * (each + 1) * 3} requests to your AI.\n` +
      `  It works in its own folder:\n  ${dataDir}\n  Cerberus can stay open.\n`,
  );
  if (!(await confirm(args))) bench.close(0);
}

const tellings: Telling[] = [];
const saved = join(dataDir, `drawn-test-${bench.stamp}.tellings.json`);
for (let run = 1; run <= runs; run++) {
  try {
    const made = await tell(play, worlds, script, { id: "shipped", label: shipped.name, presetId: shipped.id }, run);
    tellings.push(made.telling);
    if (!standIn) writeFileSync(saved, JSON.stringify({ tellings }, null, 1));
  } catch (error) {
    if (error instanceof ScriptStopped) {
      console.error(`\n  Stopped: the narrator failed three times in a row.\n  ${error.message}\n  ${error.detail}\n`);
      bench.close(1);
    }
    throw error;
  }
}

const names = script.people.map((p) => p.name);
const count = addDrawn(tellings.map((t) => countDrawn(t.turns, wants, names)));
const of = (n: number, all: number): string => `${n} of ${all}`;
const lines = [
  title,
  "",
  ...(standIn ? ["Dry run with the scripted stand-in. No AI answered, and the stand-in draws nothing, so the counts below only show that every part runs.", ""] : []),
  row("Tellings played, replies that could not be written:", `${tellings.length}, ${count.failed}`),
  "",
  row("Where something written was read, replies that set it apart for the page:", of(count.drew, count.asked)),
  row("  and as the right kind of thing:", of(count.rightKind, count.asked)),
  row("  a message on a phone:", of(count.byKind.text.right, count.byKind.text.asked)),
  row("  a letter:", of(count.byKind.letter.right, count.byKind.letter.asked)),
  row("  a note:", of(count.byKind.note.right, count.byKind.note.asked)),
  row("  a sign:", of(count.byKind.sign.right, count.byKind.sign.asked)),
  row("Drawn things in all, and those that say who wrote them:", `${count.drawn}, ${count.named}`),
  "",
  "WHAT WENT WRONG",
  row("Drawn things with no words in them:", String(count.empty)),
  row("Replies with markup in them, where only the mark belongs:", String(count.markup)),
  row("Marks in square brackets the page does not know:", String(count.unknownMarks)),
  row("Where nothing written was read, replies that drew something anyway:", of(count.drewUnasked, count.plain)),
  ...(standIn ? [] : ["", `Cost, where the AI reports one: ${bench.cost()}. Time: ${bench.minutes()} min.`, "", "Every telling in full is in:", saved]),
];
show(lines);
if (!standIn) writeFileSync(join(dataDir, `drawn-test-${bench.stamp}.txt`), `${lines.join("\n")}\n`);

// A dry run is right when every telling was played with no reply missing.
const plumbing = tellings.length === runs && tellings.every((t) => t.turns.length === each && t.turns.every((x) => !x.failed));
bench.close(standIn ? (plumbing ? 0 : 1) : tellings.length === runs ? 0 : 1);
