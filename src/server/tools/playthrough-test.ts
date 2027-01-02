// The playthrough test, with the AI you have set up in Settings.
//
//   npm run playthrough               begins the same story 10 times each as a plain AI, a plain AI
//                                     with a count of its worn phrases, and Cerberus with its heads
//                                     awake, then counts how much each repeats itself
//   ... -- --runs 5                   that many tellings of each, in place of 10
//   ... -- --stand-in                 a free dry run with no AI, in a throwaway folder
//   ... -- --yes                      without asking first
//   ... -- --detail                   also saves every telling's summary and events by version
//   ... -- path/to/story.json         uses that script in place of the one that ships
//
// It prints counts only, and saves one page of summaries to choose from
// blind. Which storyteller wrote which summary is on that page, and only
// once every round has an answer.

import "../quiet.ts";

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Digest, Fork, Item, PlayScript, Told, Version } from "./playthrough.ts";

const { Worlds } = await import("../db/worlds.ts");
const { REPLAY_TUNING, realDice } = await import("./headtest.ts");
const { decide, panelFor, panelLines } = await import("./judges.ts");
const { ScriptStopped } = await import("./scripted.ts");
const { confirm, openBench, projectRoot, row, show } = await import("./toolkit.ts");
const { choiceLeftAMark, digest, digestByWords, groupByWords, groupItems, middleRates, MIN_SHARE, playOther, rounds, scorePlay, summariesPage, tellCerberus, tellPlain, VERSION_LABEL, VERSIONS } = await import("./playthrough.ts");

const argv = process.argv.slice(2);
const args = new Set(argv);
const standIn = args.has("--stand-in");
const detail = args.has("--detail");
const runsAt = argv.indexOf("--runs");
const runs = runsAt >= 0 ? Math.max(2, Math.min(20, Math.floor(Number(argv[runsAt + 1])) || 10)) : 10;
const given = argv.find((a, i) => !a.startsWith("--") && i !== runsAt + 1);
const title = "The playthrough test";

const file = given ? resolve(given) : join(projectRoot, "tests", "fixtures", "playthrough-story.json");
if (!existsSync(file)) {
  console.error(`\n  There is no file at ${file}\n`);
  process.exit(1);
}
const script = JSON.parse(readFileSync(file, "utf8")) as PlayScript;
const each = script.scenes.reduce((n, s) => n + s.turns, 0);
const afterChoice = script.scenes.reduce((n, s, k) => n + (k + 1 > script.choice.scene ? s.turns : k + 1 === script.choice.scene ? s.turns - script.choice.turn + 1 : 0), 0);

const bench = openBench("playthrough", { standIn, heads: true });
const { app, play, worlds, dataDir } = bench;
// A story of twenty replies is short: the heads are tuned as for the blind replay, so that something comes in near the start.
app.setTuning(REPLAY_TUNING);

if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n  Start Cerberus, open Settings, add a connection and press Test. Then run this again.\n");
    bench.close(1);
  }
  if (!app.getNoteTaker().enabled) {
    console.error("\n  The note-taker is switched off in Settings. Cerberus's memory and its heads go by it, so this test needs it.\n  Switch it on, then run this again.\n");
    bench.close(1);
  }
  if (!play.second.job()) {
    console.error("\n  No AI is set up for the pretend player, or it is switched off.\n  Open Settings in Cerberus, look under Extras, at "A second story the app plays", then run this again.\n");
    bench.close(1);
  }
  // A plain reply is one request and the pretend player's message another. A Cerberus reply also has its notes and a reading for what is hidden, and now and then a head.
  const plain = 2 * runs * (2 * each + 1);
  const cerberus = runs * (4 * each + 3) + afterChoice * 4 + Math.ceil(runs * each * 0.15);
  const marking = 3 * runs + 6 + 1;
  console.log(
    `\n  ${title}\n\n` +
      `  It begins the same story ${runs} times in each of three ways with "${bench.narrator!.name}" (${bench.narratorModel}), ${each} replies a telling,\n` +
      `  with a pretend player writing the player's lines: ${3 * runs * (each + 1)} replies in all.\n` +
      `  With the pretend player's messages, Cerberus's notes and the marking, that is about ${plain + cerberus + marking} requests to your AI.\n` +
      `  Expect ${Math.max(1, Math.round((plain + cerberus + marking) / 600))} hour${plain + cerberus + marking >= 900 ? "s" : ""} or more. "-- --runs 5" halves it.\n` +
      (play.second.sameAsNarrator() ? "  The pretend player is the same AI and model as the narrator. A different one makes a fairer test: Settings, under AI, the job called Suggestions.\n" : "") +
      `  It works in its own folder:\n  ${dataDir}\n  Cerberus can stay open.\n`,
  );
  if (!(await confirm(args))) bench.close(0);
}

const stopped = (error: unknown): never => {
  if (error instanceof ScriptStopped) {
    console.error(`\n  Stopped: the narrator failed three times in a row.\n  ${error.message}\n  ${error.detail}\n  Open Settings in Cerberus and press Test on the connection, then run this again.\n`);
    bench.close(1);
  }
  throw error;
};

const tellings: Told[] = [];
let fork: Fork | null = null;
let turn = 0;
const total = 3 * runs * each;
const onTurn = (): void => {
  turn += 1;
  if (!standIn && turn % 5 === 0) console.log(`  reply [${String(turn).padStart(3)}/${total}]`);
};
// One telling of each in turn, so that a run cut short still has the same number of each.
for (let run = 1; run <= runs; run++) {
  for (const version of VERSIONS) {
    if (version === "cerberus") {
      const made = await tellCerberus(app, play, worlds, script, run, { standIn, fork: run === 1, onTurn }).catch(stopped);
      tellings.push(made.told);
      fork ??= made.fork;
    } else {
      tellings.push(await tellPlain(app, play.second, script, version, run, { standIn, onTurn }).catch(stopped));
    }
  }
}

// The same telling from its choice on, choosing the other way.
let other: { say: string; reply: string }[] = [];
if (fork) {
  if (!standIn) console.log("\n  Playing one telling again from its choice, the other way...");
  const forks = new Worlds(join(dataDir, `fork-${bench.stamp}`));
  other = await playOther(play, forks, script, fork, { standIn }).catch(stopped);
  forks.closeAll();
}

// Boiling each telling down, then grouping what they hold. Boiling down is not a mark: one judge does it, and
// the next is asked only when the first cannot be read. The sorting and the verdict on the choice are every judge's.
const panel = standIn ? null : await panelFor(app);
const digests = new Map<Told, Digest>();
if (panel) console.log("\n  Reading every telling...");
for (const told of tellings) {
  let d: Digest | null = panel ? null : digestByWords(told);
  for (const judge of panel?.each ?? []) {
    d = await digest(judge.ask, told);
    if (d) break;
  }
  if (d) digests.set(told, d);
}
const items = (pick: (d: Digest) => string[]): Item[] => tellings.flatMap((t) => (digests.get(t) ? pick(digests.get(t)!).map((text) => ({ version: t.version, run: t.run, text })) : []));
const eventItems = items((d) => d.events);
const motiveItems = items((d) => d.motives);
const sortings = async (list: Item[], what: "events" | "motives"): Promise<(number[][] | null)[]> => {
  if (!panel) return [groupByWords(list)];
  const out: (number[][] | null)[] = [];
  // Three sortings by every judge, each of a fresh shuffle, and the middle of them all counts.
  for (let i = 0; i < 3; i++) for (const judge of panel.each) out.push(await groupItems(judge.ask, list, what, realDice));
  return out;
};
if (panel) console.log("  Sorting what happened in them...");
const events = middleRates(await sortings(eventItems, "events"), eventItems);
const motives = motiveItems.length > 0 ? middleRates(await sortings(motiveItems, "motives"), motiveItems) : null;
/** Whether the choice left a mark: by more than half of the judges. Split, or unread, it is not known. */
let choiceSplit = false;
const judgedChoice = async (after: Fork["after"]): Promise<{ differs: boolean; what: string } | null> => {
  const read: ({ differs: boolean; what: string } | null)[] = [];
  for (const judge of panel?.each ?? []) read.push(await choiceLeftAMark(judge.ask, script, after, other));
  const found = decide(read.map((r) => (r === null ? null : r.differs)));
  choiceSplit = found === "tie";
  if (found === "tie" || found === "unmarked") return null;
  return { differs: found, what: read.find((r) => r?.differs === found)?.what ?? "" };
};
const choice = fork && other.length > 0 ? (panel ? await judgedChoice(fork.after) : { differs: fork.after.map((t) => t.say).join("\n") !== other.map((t) => t.say).join("\n"), what: "" }) : null;
const s = scorePlay(tellings, digests, events, motives, choice, runs);

const percent = (rate: number): string => `${Math.round(rate * 100)}%`;
const rates = (r: typeof events): string[] =>
  r === null ? ["  could not be read"] : VERSIONS.map((v: Version) => row(`  ${VERSION_LABEL[v]}:`, `${percent(r[v].rate)} of ${r[v].lines} lines`));
const lines = [
  title,
  "",
  ...(standIn ? ["Dry run with the scripted stand-in. No AI answered, so the counts below only show that every part runs.", ""] : []),
  row("Tellings of each, played and read:", VERSIONS.map((v: Version) => `${s.told[v]} and ${s.digested[v]}`).join(", ")),
  row("Replies that could not be written:", String(s.failed)),
  "",
  "How much of what happened came again in another telling of the same kind:",
  ...rates(s.events),
  "",
  "How many of the reasons people acted on came again:",
  ...(standIn ? ["  not read: the stand-in cannot say why anyone did anything"] : rates(s.motives)),
  "",
  "In the Cerberus tellings:",
  row("  Big events on the world's record, and traced to a cause:", `${s.causes.big} and ${s.causes.bigTraced}`),
  row("  Things a head brought in, and resting on a Knife, card or note:", `${s.causes.heads} and ${s.causes.headsTraced}`),
  row("  Steps of the plot that came due:", String(s.causes.plotSteps)),
  row("  One telling played both ways from a choice: did it leave a mark:", choiceSplit ? "the judges were split" : s.choice === null ? "not played, or could not be read" : s.choice.differs ? "yes" : "no"),
  ...(panel ? ["", ...panelLines(panel)] : []),
];
if (!standIn) {
  const enough = VERSIONS.every((v: Version) => s.digested[v] >= Math.ceil(runs * MIN_SHARE));
  lines.push(
    "",
    `Cost, where the AI reports one: ${bench.cost()}. Time: ${bench.minutes()} min.`,
    "",
    !enough
      ? "RESULT: not passed. Too few tellings could be played and read for the count to mean anything. Run it again."
      : s.passed
        ? "RESULT: passed. Cerberus repeated itself at most half as often as the plain AI, every big event traces to a cause, and the choice left a mark."
        : `RESULT: not passed.${s.halved ? "" : " Cerberus did not repeat itself at most half as often as the plain AI."}${s.traced ? "" : " An event could not be traced to a cause."}${s.choice?.differs ? "" : " The choice left no mark, or could not be read."}`,
  );
}
show(lines);

const all = rounds(tellings, digests, realDice);
const page = join(dataDir, `playthrough-summaries-${bench.stamp}.html`);
writeFileSync(page, summariesPage(`${script.story.title} (${script.world.name})`, script.story.opening, all));
const full: string[] = [];
if (detail) {
  for (const t of tellings) {
    const d = digests.get(t);
    full.push("", `${VERSION_LABEL[t.version]}, telling ${t.run}`, ...(d ? [`  ${d.summary}`, ...d.events.map((e) => `  happened: ${e}`), ...d.motives.map((m) => `  why: ${m}`), `  ends: ${d.ending}`] : ["  could not be read"]));
  }
  if (s.choice?.what) full.push("", `The choice: ${s.choice.what}`);
}
if (!standIn || detail) {
  const out = join(dataDir, `playthrough-${bench.stamp}.txt`);
  writeFileSync(out, `${[...lines, ...full].join("\n")}\n`);
  console.log(`  This report${detail ? ", with every telling's summary," : ""} is saved in ${out}\n`);
}
show([
  "The blind summaries",
  "",
  row("Rounds, one summary from each storyteller in each:", String(all.length)),
  "",
  "They are saved on one page:",
  page,
  ...(standIn ? [] : ["Open it in a browser and choose in each round. The page says which storyteller wrote which once every round has an answer."]),
]);

// A dry run is right when every telling was played and read, the fork was played, and the page has a round for each telling.
const plumbing = VERSIONS.every((v: Version) => s.told[v] === runs && s.digested[v] === runs) && s.failed === 0 && s.traced && other.length === afterChoice && all.length === runs;
bench.close(standIn ? (plumbing ? 0 : 1) : s.passed ? 0 : 1);
