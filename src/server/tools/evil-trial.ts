// A trial of another AI behind the Evil head, against the one the narrator uses.
//
//   npm run evil-trial -- --model NAME      the model to try, as its service names it
//   ... --url http://localhost:11434/v1     where that service answers (this is the default: Ollama on this PC)
//   ... --name "What to call it"            how the page names it once you have chosen (default: the model's name)
//   ... --hands 8                           how many hands of Knives the first part deals
//   ... --most 4.75                         stops before the run has cost this many dollars, by the public prices
//   ... -- --stand-in                       a free dry run with no AI, in a throwaway folder
//   ... -- --yes                            without asking first
//
// It works in two parts (see eviltrial.ts). First the same hands of Knives
// are put to both AIs outside any story, and code counts what came back. If
// the AI on trial never answers, or nothing it writes can be used, it stops
// there and nothing is played. Otherwise one calm story is played twice from
// the same lines, with Evil thinking once with each AI, and both tellings are
// saved on one page as A and B. Read both, choose, and the page says which
// was which and what Evil did in each.
//
// The narrator, the note-taker and the reading for what is hidden are the
// AI from Settings in both tellings. Only the AI on trial is new, and it is
// asked a handful of times. It needs an address that speaks the usual chat
// format; a service on this PC needs no key. A real run plays in its own
// folder, data/evil-trial, with the connections copied from the app's
// settings as they stand, so Cerberus can stay open and nothing in its
// Settings is changed. Run from a second copy of the code, set
// CERBERUS_SETTINGS_FROM to the data folder of the copy the app runs from.

import "../quiet.ts";

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { FitnessCount, Thinker } from "./eviltrial.ts";
import type { HeadsScript } from "./headtest.ts";

const { ScriptStopped } = await import("./scripted.ts");
const { askThinker, countFitness, dealHands, playTrial, seededDice, trialCounts, trialPage } = await import("./eviltrial.ts");
const { realDice } = await import("./headtest.ts");
const { confirm, openBench, projectRoot, row, show } = await import("./toolkit.ts");

const argv = process.argv.slice(2);
const valued = new Set(["--model", "--url", "--name", "--hands", "--most"]);
const flags = new Set<string>();
const values = new Map<string, string>();
let given: string | undefined;
for (let i = 0; i < argv.length; i += 1) {
  const a = argv[i]!;
  if (valued.has(a)) values.set(a, argv[++i] ?? "");
  else if (a.startsWith("--")) flags.add(a);
  else given = a;
}
const standIn = flags.has("--stand-in");
const title = "Who thinks for Evil";
const file = given ? resolve(given) : join(projectRoot, "tests", "fixtures", "evil-trial-story.json");
if (!existsSync(file)) {
  console.error(`\n  There is no file at ${file}\n`);
  process.exit(1);
}
const script = JSON.parse(readFileSync(file, "utf8")) as HeadsScript;
const turns = script.scenes.reduce((n, s) => n + s.turns.length, 0);
const model = (values.get("--model") ?? "").trim();
const url = (values.get("--url") ?? "http://localhost:11434/v1").trim();
const handCount = Math.max(2, Math.min(20, Number(values.get("--hands") ?? 8) || 8));
const most = Number(values.get("--most") ?? 4.75);
if (!Number.isFinite(most) || most <= 0) {
  console.error("\n  --most needs a number of dollars, such as 4.75.\n");
  process.exit(1);
}
if (!standIn && !model) {
  console.error("\n  Say which model to try: npm run evil-trial -- --model and its name, as its service names it.\n");
  process.exit(1);
}

const bench = openBench("evil-trial", { standIn, heads: true });
const { app, worlds, play, dataDir } = bench;

let usual: Thinker;
let onTrial: Thinker;
if (standIn) {
  usual = { label: "the stand-in", connectionId: null, model: "" };
  onTrial = { label: "the stand-in, a second time", connectionId: null, model: "" };
} else {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n  Start Cerberus, open Settings, add a connection and press Test. Then run this again.\n");
    bench.close(1);
  }
  // The copy of the settings this folder plays with gains one connection. The app's own Settings are not touched.
  const local = app.createConnection({ name: "On trial", kind: "openai", baseUrl: url, apiKey: "", defaultModel: model, refusalFallback: false });
  usual = { label: `${bench.narratorModel}, the narrator's AI`, connectionId: null, model: "" };
  onTrial = { label: (values.get("--name") ?? "").trim() || model, connectionId: local.id, model };
  const notes = app.getNoteTaker();
  const requests = handCount + (turns + script.scenes.length) * 2 * (notes.enabled ? 3 : 1) + 8;
  console.log(
    `\n  ${title}\n\n` +
      `  On trial behind Evil: ${onTrial.label}, at ${url}\n` +
      `  Against: ${usual.label}, through "${bench.narrator!.name}"\n\n` +
      `  First ${handCount} hands of Knives are put to each of them. If the one on trial cannot do the job, it stops there.\n` +
      `  Then a scripted story of ${turns} turns is played twice. That is about ${requests} requests to "${bench.narrator!.name}",\n` +
      `  and a handful to the AI on trial. Expect about half an hour.\n` +
      `  It stops before it has cost $${most.toFixed(2)}, by the public prices.\n` +
      `  It works in its own folder:\n  ${dataDir}\n  Cerberus can stay open, and its Settings are not changed.\n`,
  );
  if (!(await confirm(flags))) bench.close(0);
}

// What the run has cost, and the dearest stretch between two looks, so that a next one that may not fit is never begun.
const before = app.getSetting<number>("cost.total", 0);
const spent = (): number => app.getSetting<number>("cost.total", 0) - before;
let seen = 0;
let dearest = 0;
class TooDear extends Error {}
const watchCost = (): void => {
  const now = spent();
  dearest = Math.max(dearest, now - seen);
  seen = now;
  if (!standIn && now + dearest > most) throw new TooDear();
};

const stopped = (error: unknown): never => {
  if (error instanceof TooDear) {
    console.error(`\n  Stopped: it had cost $${spent().toFixed(2)}, and the next reply could have taken it past $${most.toFixed(2)}.\n  The story was not played to the end, so there is no page to read.\n`);
    bench.close(1);
  }
  if (error instanceof ScriptStopped) {
    console.error(`\n  Stopped: the narrator failed three times in a row.\n  ${error.message}\n  ${error.detail}\n  Open Settings in Cerberus and press Test on the connection, then run this again.\n`);
    bench.close(1);
  }
  throw error;
};
const tick = (what: string) => {
  let done = 0;
  return (total: number) => (): void => {
    done += 1;
    if (!standIn) console.log(`  ${what} [${String(done).padStart(2)}/${total}]`);
  };
};
const seconds = (c: FitnessCount): string => (c.seconds === null ? "none came" : `${c.seconds.toFixed(1)} s`);
const fitnessRows = (c: FitnessCount): string[] => [
  `${c.label}:`,
  row("  Hands answered:", `${c.answered} of ${c.hands}`),
  row("  Answers with an idea that code could read:", `${c.readable} of ${c.hands}`),
  row("  Answers with an idea that code let through:", `${c.usable} of ${c.hands}`),
  row("  Ideas written, and thrown out by code:", `${c.ideas}, ${c.thrownOut}`),
  row("  The middle time for one answer:", seconds(c)),
];

// The seed is made once, so the hands of the first part and Evil's hands in both tellings can be dealt again the same.
const seed = realDice(2 ** 31);
const dealt = await dealHands(play, worlds, script, handCount, seededDice(seed));

// The AI on trial goes first: if it cannot do the job, nothing else is spent.
if (!standIn) console.log(`\n  Putting ${handCount} hands to ${onTrial.label}...`);
const trialFitness = await askThinker(play, app, onTrial, dealt, tick("hand")(handCount));
const trialCount = countFitness(trialFitness);
const lines: string[] = [title, "", ...(standIn ? ["Dry run with the scripted stand-in. No AI answered, so only the parts that code decides are measured.", ""] : [])];

if (!standIn && trialCount.usable === 0) {
  lines.push(
    "The same hands of Knives, put to the AI on trial outside any story:",
    ...fitnessRows(trialCount),
    "",
    trialCount.answered === 0
      ? `RESULT: it never answered. Nothing was played. Check that the service at ${url} is running and has a model called ${model}.`
      : "RESULT: it answered, and nothing it wrote could be used as an idea, so a telling with it would show nothing. Nothing was played.",
  );
  show(lines);
  writeFileSync(join(dataDir, `evil-trial-${bench.stamp}.txt`), `${lines.join("\n")}\n`);
  bench.close(1);
}

if (!standIn) console.log(`\n  Putting the same hands to ${usual.label}...`);
const usualFitness = await askThinker(play, app, usual, dealt, tick("hand")(handCount));
const asked = { hands: dealt.hands, fitness: [usualFitness, trialFitness] };

if (!standIn) console.log("\n  Playing the story twice...");
const turn = tick("reply")(turns * 2);
seen = spent();
const onTurn = (): void => {
  turn();
  watchCost();
};
const pair = await playTrial(play, worlds, app, script, [usual, onTrial], { standIn, seed, dice: realDice, onTurn }).catch(stopped);
const counts = trialCounts(pair);
const out = join(dataDir, `evil-trial-${bench.stamp}.html`);
writeFileSync(out, trialPage(pair, asked));

lines.push(
  "The same hands of Knives, put to each of them outside any story:",
  ...fitnessRows(countFitness(usualFitness)),
  ...fitnessRows(trialCount),
  "",
  "The story, told twice:",
  row("  Turns in each telling:", String(counts.turns)),
  row("  Replies that could not be written, both tellings:", String(counts.failed)),
  row("  Times Evil chose something, both tellings:", String(counts.acted)),
  row("  Of those, shown in the story:", String(counts.shown)),
  row("  Tellings in which nothing Evil chose reached the story:", `${counts.quietSides} of 2`),
);
if (!standIn) lines.push("", `Cost, where the AI reports one: $${spent().toFixed(2)}. Time: ${bench.minutes()} min.`);
lines.push(
  "",
  "The two tellings are saved as A and B on one page:",
  out,
  ...(standIn ? [] : ["Open it in a browser, read both and choose. The page says which was which once you have chosen."]),
  ...(counts.quietSides > 0 && !standIn ? ["In at least one telling nothing Evil chose reached the story, so there is less to compare than there could be."] : []),
);
show(lines);
if (!standIn) writeFileSync(join(dataDir, `evil-trial-${bench.stamp}.txt`), `${lines.join("\n")}\n`);
// A dry run is right when the stand-in answered every hand with something usable and both tellings were played to the end.
const plumbing = countFitness(usualFitness).usable === handCount && trialCount.usable === handCount && counts.failed === 0 && pair.sides.every((s) => s.turns.length === turns);
bench.close(standIn ? (plumbing ? 0 : 1) : counts.failed === 0 ? 0 : 1);
