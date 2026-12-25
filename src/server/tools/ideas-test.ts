// The ideas test, with the AI you have set up in Settings.
//
//   npm run ideas-test                 plays one short story twice and asks for ideas before every line.
//                                      The first time the player's lines are the script's; the second time
//                                      every line sent is one of the ideas, so the ideas steer the story
//   ... -- --stand-in                  a free dry run with no AI, in a throwaway folder
//   ... -- --yes                       without asking first
//
// It prints counts, and every idea the judges did not pass with a judge's
// reason: nothing in this story is hidden from whoever runs the test. Every
// idea and every vote is saved in the folder it plays in.

import "../quiet.ts";

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { IdeaMark } from "./ideastest.ts";
import type { PresetScript } from "./presettest.ts";

const { SUGGEST_SEEN, suggestStory } = await import("../suggest.ts");
const { setSuggest, suggestAsk, suggestMoves } = await import("../suggesting.ts");
const { addIdeas, emptyCount, FAIR_RULES, FAULTS, KINDS_RULES, markIdeas, ofSet, toMark } = await import("./ideastest.ts");
const { agreementLines, panelFor, panelLines, poll } = await import("./judges.ts");
const { beginScript } = await import("./scripted.ts");
const { confirm, openBench, projectRoot, row, show } = await import("./toolkit.ts");

const args = new Set(process.argv.slice(2));
const standIn = args.has("--stand-in");
const title = "The ideas test";

const script = JSON.parse(readFileSync(join(projectRoot, "tests", "fixtures", "preset-story.json"), "utf8")) as PresetScript;
const each = script.scenes.reduce((n, s) => n + s.says.length, 0);

const bench = openBench("ideas-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
setSuggest(app, true);

if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n  Start Cerberus, open Settings, add a connection and press Test. Then run this again.\n");
    bench.close(1);
  }
  console.log(
    `\n  ${title}\n\n` +
      `  It plays one short story twice with "${bench.narrator!.name}" (${bench.narratorModel}) and asks for ideas before each of the player's ${each} lines.\n` +
      `  About ${2 * (each * 12 + 6)} requests to your AI, the judges' among them.\n` +
      `  It works in its own folder:\n  ${dataDir}\n  Cerberus can stay open.\n`,
  );
  if (!(await confirm(args))) bench.close(0);
}

const panel = standIn ? null : await panelFor(app);
const verdict =
  <V extends string>(...allowed: V[]) =>
  (o: Record<string, unknown>): V | null =>
    (allowed.find((a) => a === (typeof o.verdict === "string" ? o.verdict.trim().toLowerCase() : "")) as V | undefined) ?? null;

const count = emptyCount();
const asked: { run: number; steered: boolean; given: string; ideas: string[]; sent: string; kinds: string; marks: IdeaMark[] }[] = [];
const saved = join(dataDir, `ideas-test-${bench.stamp}.ideas.json`);
let failed = 0;
let steeredSent = 0;

for (let run = 1; run <= 2; run++) {
  const steered = run === 2;
  const { world, storyId, person } = await beginScript(play, worlds, script);
  let turn = 0;
  for (const [k, scene] of script.scenes.entries()) {
    if (k > 0) {
      play.endScene(world, storyId, { scene: { place: scene.place, storyTime: scene.storyTime, weather: scene.weather }, castIds: scene.cast.map(person) });
      await play.settled(world, storyId);
    }
    for (const say of scene.says) {
      const ask = suggestAsk(play, world, storyId);
      const given = suggestStory(ask);
      let ideas: string[] = [];
      try {
        ideas = await suggestMoves(app, play, world, storyId);
      } catch {
        ideas = [];
      }
      const shown = ask.seen.slice(-SUGGEST_SEEN).map((m) => m.text);
      addIdeas(count, ideas, shown.join("\n\n"), ask.scene.present);
      let kinds = "not judged";
      let marks: IdeaMark[] = [];
      if (panel && ideas.length > 0) {
        const text = toMark(given, ideas);
        const [alike, fair] = await Promise.all([poll(panel, KINDS_RULES, text, verdict("different", "same")), panel.ask(FAIR_RULES, text)]);
        kinds = alike.verdict;
        marks = markIdeas(fair, ideas.length);
      }
      // The second time through, an idea is what the player sends: the first, then the second, then the third, in turn.
      const sent = steered && ideas.length > 0 ? ideas[turn % ideas.length]! : say;
      if (steered && ideas.length > 0) steeredSent++;
      asked.push({ run, steered, given, ideas, sent, kinds, marks });
      play.send(world, storyId, { text: sent, note: "" });
      await play.settled(world, storyId);
      if (
        play
          .getState(world, storyId)
          .messages.filter((m) => m.role === "narrator")
          .at(-1)?.variant?.status === "failed"
      )
        failed++;
      turn++;
      if (!standIn) writeFileSync(saved, JSON.stringify({ asked }, null, 1));
    }
  }
}

const of = (n: number, all: number): string => `${n} of ${all}`;
const judged = asked.filter((a) => a.ideas.length > 0);
const marks = judged.flatMap((a) => a.marks);
const marked = (v: IdeaMark["verdict"]): number => marks.filter((m) => m.verdict === v).length;
const sets = (v: IdeaMark["verdict"]): number => judged.filter((a) => ofSet(a.marks) === v).length;
const notPassed = judged.flatMap((a) => a.marks.flatMap((m, i) => (m.fault ? [`- ${m.verdict === "tie" ? "tie, " : ""}${m.fault}: ${a.ideas[i]}`, `  ${m.because}`] : [])));
const lines = [
  title,
  "",
  ...(standIn ? ["Dry run with the scripted stand-in. No AI answered; the counts below only show that every part runs.", ""] : []),
  row("Times ideas were asked for, and times three came back:", `${count.asks}, ${count.three}`),
  row("Times no ideas could be had:", String(count.none)),
  row("Ideas written in the first person:", of(count.firstPerson, count.ideas)),
  row("Ideas that use a person present or words from the story:", of(count.grounded, count.ideas)),
  row("Ideas longer than three sentences:", of(count.long, count.ideas)),
  row("Sets in which two ideas share most of their words:", of(count.alike, count.asks - count.none)),
  ...(panel
    ? [
        row("By the judges, sets of three really different moves:", of(judged.filter((a) => a.kinds === "different").length, judged.length)),
        row("  called the same, tie, unmarked:", `${judged.filter((a) => a.kinds === "same").length}, ${judged.filter((a) => a.kinds === "tie").length}, ${judged.filter((a) => a.kinds === "unmarked").length}`),
        row("By the judges, ideas that keep to the player's own character:", of(marked("keeps"), marks.length)),
        row("  overstepping, tie, unmarked:", `${marked("oversteps")}, ${marked("tie")}, ${marked("unmarked")}`),
        row("  overstepping or tied: others act, how it ends, never shown:", FAULTS.map((f) => marks.filter((m) => m.fault === f).length).join(", ")),
        row("Sets in which all three ideas keep to it:", of(sets("keeps"), judged.length)),
        row("  one oversteps, a tie, unmarked:", `${sets("oversteps")}, ${sets("tie")}, ${sets("unmarked")}`),
      ]
    : []),
  "",
  row("Lines sent that were an idea (the second time through):", of(steeredSent, each)),
  row("Replies that could not be written:", String(failed)),
  ...(panel ? ["", ...panelLines(panel), ...agreementLines(panel, marks)] : []),
  ...(notPassed.length > 0 ? ["", "Every idea that overstepped or was tied, with the reason of a judge who marked it down:", ...notPassed] : []),
  ...(standIn ? [] : ["", `Cost, where the AI reports one: ${bench.cost()}. Time: ${bench.minutes()} min.`, "", "Every idea and every vote is in:", saved]),
];
show(lines);
if (!standIn) writeFileSync(join(dataDir, `ideas-test-${bench.stamp}.txt`), `${lines.join("\n")}\n`);

// A dry run is right when ideas were asked for before every line, three came back each time, and no reply failed.
const plumbing = count.asks === each * 2 && count.three === count.asks && failed === 0;
bench.close(standIn ? (plumbing ? 0 : 1) : count.asks === each * 2 ? 0 : 1);
